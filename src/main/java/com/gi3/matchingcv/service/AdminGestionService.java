package com.gi3.matchingcv.service;

import com.gi3.matchingcv.model.Candidature;
import com.gi3.matchingcv.model.Offre;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.model.enums.TypeNotification;
import com.gi3.matchingcv.repository.OffreRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Objects;

/**
 * Actions définitives de l'administration : suppression d'un compte, suppression d'une offre
 * et envoi d'annonces (dans l'application et/ou par email) à un public choisi.
 * Chaque action est inscrite au journal d'audit.
 */
@Service
@Transactional
public class AdminGestionService {

    public enum Cible { ETUDIANT, RECRUTEUR, TOUS, UTILISATEUR }

    public record Annonce(Cible cible, Long utilisateurId, String titre, String message, String lien,
                          boolean application, boolean email) {}

    public record ResultatAnnonce(int destinataires, int emails, boolean emailDisponible) {}

    private final UtilisateurRepository utilisateurs;
    private final OffreRepository offres;
    private final DonneesPersonnellesService donnees;
    private final NotificationService notifications;
    private final EmailNotificationService emails;
    private final AuditService audit;
    private final EntityManager em;

    public AdminGestionService(UtilisateurRepository utilisateurs, OffreRepository offres, DonneesPersonnellesService donnees,
                               NotificationService notifications, EmailNotificationService emails, AuditService audit,
                               EntityManager em) {
        this.utilisateurs = utilisateurs;
        this.offres = offres;
        this.donnees = donnees;
        this.notifications = notifications;
        this.emails = emails;
        this.audit = audit;
        this.em = em;
    }

    // ------------------------------------------------------------------ Comptes

    /**
     * Supprime un compte candidat ou recruteur : même effet que la suppression demandée par l'utilisateur
     * (activité fermée, données effacées, coordonnées anonymisées, sessions révoquées).
     * Un compte administrateur se suspend mais ne se supprime pas ici.
     */
    public void supprimerUtilisateur(Long id, Long adminId) {
        Utilisateur u = utilisateurs.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
        if (Objects.equals(id, adminId))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vous ne pouvez pas supprimer votre propre compte.");
        if (u.getRole() == Role.ADMIN)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Un compte administrateur ne peut pas être supprimé : suspendez-le.");
        if (DonneesPersonnellesService.supprime(u))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce compte est déjà supprimé.");
        String cible = nom(u) + " (" + u.getEmail() + ", " + libelleRole(u.getRole()) + ")";
        donnees.supprimerCompte(u);
        audit.journaliser(adminId, "SUPPRIMER_UTILISATEUR", "Utilisateur #" + id + " " + cible, null);
    }

    // ------------------------------------------------------------------ Offres

    /**
     * Supprime définitivement une offre et tout ce qui en dépend : candidatures, messages, historique,
     * CV envoyés, signalements, notifications et enregistrements. Le recruteur et les candidats concernés
     * sont prévenus (notification et email).
     */
    public void supprimerOffre(Long id, String motif, Long adminId) {
        Offre offre = offres.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Offre introuvable."));
        String titre = offre.getTitre();
        Long recruteurId = offre.getRecruteur() != null ? offre.getRecruteur().getId() : null;
        List<Candidature> liees = em.createQuery("SELECT c FROM Candidature c JOIN FETCH c.etudiant WHERE c.offre.id = :id", Candidature.class)
                .setParameter("id", id).getResultList();
        List<Long> candidatureIds = liees.stream().map(Candidature::getId).toList();
        List<Long> etudiantIds = liees.stream().map(c -> c.getEtudiant().getId()).distinct().toList();
        String raison = motif == null || motif.isBlank() ? null : motif.strip();

        // Dépendances sans cascade JPA, supprimées avant l'offre.
        if (!candidatureIds.isEmpty()) {
            for (String jpql : List.of(
                    "DELETE FROM Message m WHERE m.candidature.id IN :ids",
                    "DELETE FROM CandidatureEvenement e WHERE e.candidature.id IN :ids",
                    "DELETE FROM CandidatureCv c WHERE c.candidatureId IN :ids",
                    "DELETE FROM Signalement s WHERE s.candidatureId IN :ids",
                    "DELETE FROM ConversationPreference p WHERE p.candidatureId IN :ids",
                    "DELETE FROM Notification n WHERE n.candidature.id IN :ids")) {
                em.createQuery(jpql).setParameter("ids", candidatureIds).executeUpdate();
            }
        }
        em.createQuery("DELETE FROM Notification n WHERE n.offre.id = :id").setParameter("id", id).executeUpdate();
        em.createQuery("DELETE FROM SavedOffer s WHERE s.offerId = :id").setParameter("id", id).executeUpdate();
        em.flush();
        em.clear();
        // Candidatures et compétences demandées suivent l'offre (cascade).
        offres.delete(offres.findById(id).orElseThrow());
        em.flush();

        String suffixe = raison == null ? "" : " Motif : " + raison;
        if (recruteurId != null) {
            notifications.notifier(recruteurId, TypeNotification.OFFRE_CLOTUREE, "Offre supprimée",
                    "Votre offre « " + titre + " » a été supprimée par l'administration." + suffixe,
                    "/mes-offres.html", null, null, null, null, adminId);
        }
        for (Long etudiantId : etudiantIds) {
            notifications.notifier(etudiantId, TypeNotification.OFFRE_CLOTUREE, "Offre retirée",
                    "L'offre « " + titre + " » à laquelle vous aviez postulé a été retirée de la plateforme.",
                    "/offres-recommandees.html", null, null, null, null, adminId);
        }
        audit.journaliser(adminId, "SUPPRIMER_OFFRE", "Offre #" + id + " '" + titre + "'",
                (raison == null ? "" : raison + " · ") + candidatureIds.size() + " candidature(s) supprimée(s)");
    }

    // ------------------------------------------------------------------ Annonces

    public ResultatAnnonce envoyerAnnonce(Annonce a, Long adminId) {
        String titre = a.titre() == null ? "" : a.titre().strip();
        String message = a.message() == null ? "" : a.message().strip();
        String lien = a.lien() == null || a.lien().isBlank() ? null : a.lien().strip();
        if (titre.isEmpty() || titre.length() > 120)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le titre est obligatoire (120 caractères maximum).");
        if (message.isEmpty() || message.length() > 1000)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le message est obligatoire (1000 caractères maximum).");
        // Lien interne uniquement : pas d'adresse externe glissée dans une annonce officielle.
        if (lien != null && (!lien.startsWith("/") || lien.startsWith("//") || lien.length() > 200))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le lien doit être une page de MatchingCV, par exemple /offres-recommandees.html.");
        if (!a.application() && !a.email())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez au moins un canal : application ou email.");
        if (a.cible() == null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez les destinataires.");
        boolean emailDisponible = emails.disponible();
        if (a.email() && !a.application() && !emailDisponible)
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Le serveur d'emails n'est pas configuré : envoyez l'annonce dans l'application.");

        List<Utilisateur> destinataires = destinataires(a.cible(), a.utilisateurId());
        if (destinataires.isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Aucun destinataire actif pour ce choix.");

        if (a.application()) {
            for (Utilisateur u : destinataires) {
                notifications.notifier(u.getId(), TypeNotification.ANNONCE, titre, message, lien, null, null, null, null, adminId);
            }
        }
        int nbEmails = 0;
        if (a.email() && emailDisponible) {
            List<Long> ids = destinataires.stream().map(Utilisateur::getId).toList();
            nbEmails = ids.size();
            Runnable envoi = () -> emails.envoyerAnnonce(ids, titre, message, lien);
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCommit() { envoi.run(); }
                });
            } else {
                envoi.run();
            }
        }
        String canaux = (a.application() ? "application" : "") + (a.application() && a.email() ? " + " : "") + (a.email() ? "email" : "");
        audit.journaliser(adminId, "ENVOYER_ANNONCE", "« " + titre + " » → " + libelleCible(a.cible(), destinataires),
                destinataires.size() + " destinataire(s) · " + canaux);
        return new ResultatAnnonce(destinataires.size(), nbEmails, emailDisponible);
    }

    private List<Utilisateur> destinataires(Cible cible, Long utilisateurId) {
        if (cible == Cible.UTILISATEUR) {
            if (utilisateurId == null)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez l'utilisateur destinataire.");
            Utilisateur u = utilisateurs.findById(utilisateurId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Utilisateur introuvable."));
            return u.isActive() && !DonneesPersonnellesService.supprime(u) ? List.of(u) : List.of();
        }
        return utilisateurs.findAll().stream()
                .filter(Utilisateur::isActive)
                .filter(u -> !DonneesPersonnellesService.supprime(u))
                .filter(u -> switch (cible) {
                    case ETUDIANT -> u.getRole() == Role.ETUDIANT;
                    case RECRUTEUR -> u.getRole() == Role.RECRUTEUR;
                    default -> u.getRole() == Role.ETUDIANT || u.getRole() == Role.RECRUTEUR;
                })
                .toList();
    }

    private static String libelleCible(Cible cible, List<Utilisateur> destinataires) {
        return switch (cible) {
            case ETUDIANT -> "tous les candidats";
            case RECRUTEUR -> "tous les recruteurs";
            case TOUS -> "candidats et recruteurs";
            case UTILISATEUR -> destinataires.isEmpty() ? "un utilisateur" : nom(destinataires.get(0));
        };
    }

    private static String libelleRole(Role r) {
        return r == Role.ETUDIANT ? "candidat" : r == Role.RECRUTEUR ? "recruteur" : "administrateur";
    }

    private static String nom(Utilisateur u) {
        String n = ((u.getPrenom() == null ? "" : u.getPrenom()) + " " + (u.getNom() == null ? "" : u.getNom())).strip();
        return n.isEmpty() ? "Utilisateur" : n;
    }
}

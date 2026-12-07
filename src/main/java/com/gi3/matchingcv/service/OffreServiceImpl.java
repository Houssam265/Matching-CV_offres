package com.gi3.matchingcv.service;

import com.gi3.matchingcv.dto.*;
import com.gi3.matchingcv.model.*;
import com.gi3.matchingcv.model.enums.*;
import com.gi3.matchingcv.repository.*;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.*;

import com.gi3.matchingcv.event.OffrePublieeEvent;
import org.springframework.context.ApplicationEventPublisher;

@Service
@Transactional
public class OffreServiceImpl implements OffreService {
    private final OffreRepository offres;
    private final RecruteurRepository recruteurs;
    private final CandidatureRepository candidatures;
    private final CompetenceService competences;
    private final ApplicationEventPublisher eventPublisher;

    public OffreServiceImpl(OffreRepository offres, RecruteurRepository recruteurs,
                            CandidatureRepository candidatures, CompetenceService competences) {
        this(offres, recruteurs, candidatures, competences, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public OffreServiceImpl(OffreRepository offres, RecruteurRepository recruteurs,
                            CandidatureRepository candidatures, CompetenceService competences,
                            ApplicationEventPublisher eventPublisher) {
        this.offres = offres; this.recruteurs = recruteurs;
        this.candidatures = candidatures; this.competences = competences;
        this.eventPublisher = eventPublisher;
    }

    /** Candidatures encore en cours lors d'une clôture : les candidats sont prévenus. */
    static final java.util.Set<StatutCandidature> EN_COURS =
            java.util.EnumSet.of(StatutCandidature.ENVOYEE, StatutCandidature.VUE, StatutCandidature.ENTRETIEN);

    private void signalerCloture(Offre offre) {
        if (eventPublisher == null) return;
        List<Long> etudiants = candidatures.findByOffreIdAndStatutIn(offre.getId(), EN_COURS).stream()
                .map(c -> c.getEtudiant().getId()).distinct().toList();
        if (!etudiants.isEmpty())
            eventPublisher.publishEvent(new com.gi3.matchingcv.event.OffreClotureeEvent(offre.getId(), offre.getTitre(), etudiants));
    }

    private Recruteur recruteur(Long id) {
        if (id == null) throw new IllegalArgumentException("Le recruteur est obligatoire.");
        return recruteurs.findById(id).orElseThrow(() -> new EntityNotFoundException("Recruteur introuvable."));
    }

    private Offre offre(Long id) {
        return offres.findById(id).orElseThrow(() -> new EntityNotFoundException("Offre introuvable."));
    }

    private Offre possedee(Long id, Long recruteurId) {
        recruteur(recruteurId);
        Offre offre = offre(id);
        if (!Objects.equals(offre.getRecruteur().getId(), recruteurId))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cette offre appartient à un autre recruteur.");
        return offre;
    }

    @Override
    public OffreDto creer(OffreRequest request) {
        Recruteur recruteur = recruteur(request.recruteurId());
        if (recruteur.getNomEntreprise() == null || recruteur.getNomEntreprise().isBlank()) {
            throw new IllegalArgumentException("Renseignez d'abord le nom de votre entreprise dans « Mon entreprise » avant de publier une offre.");
        }
        Offre offre = new Offre();
        offre.setRecruteur(recruteur);
        appliquer(offre, request);
        offre.setDatePublication(LocalDateTime.now());
        Offre saved = offres.save(offre);
        if (eventPublisher != null) {
            eventPublisher.publishEvent(new OffrePublieeEvent(saved.getId(), saved.getRecruteur().getId(), saved.getTitre()));
        }
        return OffreDto.from(saved);
    }

    @Override
    public OffreDto modifier(Long id, OffreRequest request) {
        Offre offre = possedee(id, request.recruteurId());
        appliquer(offre, request);
        long total = candidatures.countByOffreId(offre.getId());
        long aTraiter = candidatures.countByOffreIdAndStatut(offre.getId(), StatutCandidature.ENVOYEE);
        return OffreDto.from(offres.save(offre), total, aTraiter);
    }

    private void appliquer(Offre offre, OffreRequest request) {
        if (request.titre() == null || request.titre().isBlank() || request.titre().length() > 255 ||
                request.description() == null || request.description().isBlank() || request.description().length() > 4000 ||
                request.domaine() == null || request.domaine().isBlank() || request.domaine().length() > 255 ||
                request.localisation() == null || request.localisation().isBlank() || request.localisation().length() > 255 ||
                request.typeContrat() == null)
            throw new IllegalArgumentException("Titre, description, domaine, localisation et type de contrat sont obligatoires (longueurs maximales : 255, description : 4000).");
        if (request.competences() == null || request.competences().stream()
                .noneMatch(c -> c != null && c.typeExigence() == TypeExigence.REQUISE))
            throw new IllegalArgumentException("Au moins une compétence REQUISE est obligatoire.");

        if (request.dateLimite() != null && request.dateLimite().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("La date limite de candidature doit être future.");
        }
        offre.setDateLimite(request.dateLimite());

        Map<Long, OffreCompetence> existantes = new HashMap<>();
        offre.getOffreCompetences().forEach(c -> existantes.put(c.getCompetence().getId(), c));
        Set<Long> ids = new HashSet<>();
        List<OffreCompetence> selections = new ArrayList<>();
        for (OffreRequest.Exigence exigence : request.competences()) {
            if (exigence == null || exigence.competenceId() == null || exigence.typeExigence() == null)
                throw new IllegalArgumentException("Compétence et type d'exigence obligatoires.");
            if (!ids.add(exigence.competenceId()))
                throw new IllegalArgumentException("Une compétence ne peut figurer deux fois dans une offre.");
            Competence competence = competences.trouverParId(exigence.competenceId());
            OffreCompetence lien = existantes.get(competence.getId());
            // Une compétence rejetée après publication reste consultable et peut être conservée ou remplacée.
            if (!(competence.getStatut() == StatutCompetence.REJETEE && lien != null))
                CompetenceOffrePolicy.verifierUtilisable(competence, request.recruteurId());
            if (lien == null) {
                lien = new OffreCompetence(); lien.setOffre(offre); lien.setCompetence(competence);
            }
            selections.add(lien);
        }
        // Réutiliser les liens évite un conflit d'unicité lors de la mise à jour JPA.
        for (int i = 0; i < selections.size(); i++)
            selections.get(i).setTypeExigence(request.competences().get(i).typeExigence());
        offre.getOffreCompetences().removeIf(c -> !ids.contains(c.getCompetence().getId()));
        selections.stream().filter(c -> !offre.getOffreCompetences().contains(c)).forEach(offre.getOffreCompetences()::add);
        offre.setTitre(request.titre().trim()); offre.setDescription(request.description().trim());
        offre.setDomaine(request.domaine().trim()); offre.setLocalisation(request.localisation().trim());
        offre.setTypeContrat(request.typeContrat());
    }

    @Override
    public OffreDto cloturer(Long id, Long recruteurId) {
        Offre offre = possedee(id, recruteurId);
        boolean etaitActive = offre.getStatut() == StatutOffre.ACTIVE;
        offre.setStatut(StatutOffre.CLOTUREE);
        if (etaitActive) signalerCloture(offre);
        long total = candidatures.countByOffreId(offre.getId());
        long aTraiter = candidatures.countByOffreIdAndStatut(offre.getId(), StatutCandidature.ENVOYEE);
        return OffreDto.from(offres.save(offre), total, aTraiter);
    }

    @Override
    public OffreDto rouvrir(Long id, Long recruteurId, LocalDateTime nouvelleDateLimite) {
        Offre offre = possedee(id, recruteurId);
        if (nouvelleDateLimite != null) {
            if (nouvelleDateLimite.isBefore(LocalDateTime.now())) {
                throw new IllegalArgumentException("La date limite de candidature doit être future.");
            }
            offre.setDateLimite(nouvelleDateLimite);
        } else {
            if (offre.getDateLimite() != null && offre.getDateLimite().isBefore(LocalDateTime.now())) {
                offre.setDateLimite(null);
            }
        }
        offre.setStatut(StatutOffre.ACTIVE);
        long total = candidatures.countByOffreId(offre.getId());
        long aTraiter = candidatures.countByOffreIdAndStatut(offre.getId(), StatutCandidature.ENVOYEE);
        return OffreDto.from(offres.save(offre), total, aTraiter);
    }

    @Override
    public OffreDto dupliquer(Long id, Long recruteurId) {
        Offre source = possedee(id, recruteurId);
        Offre copie = new Offre();
        copie.setRecruteur(source.getRecruteur());
        copie.setTitre(source.getTitre());
        copie.setDescription(source.getDescription());
        copie.setDomaine(source.getDomaine());
        copie.setLocalisation(source.getLocalisation());
        copie.setTypeContrat(source.getTypeContrat());
        copie.setStatut(StatutOffre.ACTIVE);
        copie.setDatePublication(LocalDateTime.now());
        copie.setDateLimite(null);

        for (OffreCompetence oc : source.getOffreCompetences()) {
            OffreCompetence lien = new OffreCompetence();
            lien.setOffre(copie);
            lien.setCompetence(oc.getCompetence());
            lien.setTypeExigence(oc.getTypeExigence());
            copie.getOffreCompetences().add(lien);
        }

        Offre saved = offres.save(copie);
        if (eventPublisher != null) {
            eventPublisher.publishEvent(new OffrePublieeEvent(saved.getId(), saved.getRecruteur().getId(), saved.getTitre()));
        }
        return OffreDto.from(saved, 0L, 0L);
    }

    @Scheduled(cron = "0 0 * * * *") // Vérification toutes les heures
    @Override
    public int cloturerOffresEchues() {
        List<Offre> echues = offres.findByStatutAndDateLimiteBefore(StatutOffre.ACTIVE, LocalDateTime.now());
        for (Offre o : echues) {
            o.setStatut(StatutOffre.CLOTUREE);
            signalerCloture(o);
        }
        if (!echues.isEmpty()) {
            offres.saveAll(echues);
        }
        return echues.size();
    }

    @Override
    public void supprimer(Long id, Long recruteurId) {
        Offre offre = possedee(id, recruteurId);
        if (candidatures.existsByOffreId(id))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette offre a reçu des candidatures. Clôturez-la pour la retirer des listes publiques.");
        offres.delete(offre);
    }

    @Override
    @Transactional(readOnly = true)
    public OffreDto trouver(Long id, Long recruteurId) {
        Offre offre = recruteurId == null ? offre(id) : possedee(id, recruteurId);
        if (recruteurId == null && (offre.getStatut() != StatutOffre.ACTIVE || (offre.getRecruteur() != null && !offre.getRecruteur().isActif())))
            throw new EntityNotFoundException("Offre introuvable.");
        if (recruteurId != null) {
            long total = candidatures.countByOffreId(offre.getId());
            long aTraiter = candidatures.countByOffreIdAndStatut(offre.getId(), StatutCandidature.ENVOYEE);
            return OffreDto.from(offre, total, aTraiter);
        }
        return OffreDto.publique(offre); // compétences non validées masquées aux candidats
    }

    @Override
    @Transactional(readOnly = true)
    public List<OffreDto> listerParRecruteur(Long recruteurId) {
        recruteur(recruteurId);
        return offres.findByRecruteurIdOrderByDatePublicationDesc(recruteurId).stream()
                .map(o -> {
                    long total = candidatures.countByOffreId(o.getId());
                    long aTraiter = candidatures.countByOffreIdAndStatut(o.getId(), StatutCandidature.ENVOYEE);
                    return OffreDto.from(o, total, aTraiter);
                })
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<OffreDto> listerPubliques(String domaine, String localisation, TypeContrat typeContrat) {
        return offres.findByStatut(StatutOffre.ACTIVE).stream()
                .filter(o -> o.getRecruteur() == null || o.getRecruteur().isActif())
                .filter(o -> o.getDateLimite() == null || o.getDateLimite().isAfter(LocalDateTime.now()))
                .filter(o -> contient(o.getDomaine(), domaine) && contient(o.getLocalisation(), localisation))
                .filter(o -> typeContrat == null || o.getTypeContrat() == typeContrat)
                .sorted(Comparator.comparing(Offre::getDatePublication, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(OffreDto::publique).toList();
    }

    private boolean contient(String valeur, String filtre) {
        return filtre == null || filtre.isBlank() || (valeur != null &&
                valeur.toLowerCase(Locale.ROOT).contains(filtre.trim().toLowerCase(Locale.ROOT)));
    }
}

package com.gi3.matchingcv.service;

import com.gi3.matchingcv.dto.ConversationDetailDto;
import com.gi3.matchingcv.dto.ConversationDto;
import com.gi3.matchingcv.dto.MessageDto;
import com.gi3.matchingcv.model.Candidature;
import com.gi3.matchingcv.model.ConversationPreference;
import com.gi3.matchingcv.model.Message;
import com.gi3.matchingcv.model.Signalement;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.model.enums.TypeNotification;
import com.gi3.matchingcv.repository.AdministrateurRepository;
import com.gi3.matchingcv.repository.CandidatureRepository;
import com.gi3.matchingcv.repository.ConversationPreferenceRepository;
import com.gi3.matchingcv.repository.SignalementRepository;
import com.gi3.matchingcv.repository.MessageRepository;
import com.gi3.matchingcv.repository.NotificationRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

/**
 * Messagerie recruteur ↔ candidat, sur le modèle des plateformes d'emploi :
 * <ul>
 *   <li>une conversation par candidature, limitée à ses deux participants ;</li>
 *   <li>le recruteur ouvre la conversation, le candidat répond ensuite ;</li>
 *   <li>la conversation passe en lecture seule si la candidature est refusée ou retirée ;</li>
 *   <li>aucune adresse email n'est échangée : tout passe par la plateforme ;</li>
 *   <li>chaque participant peut épingler, archiver, mettre en sourdine, bloquer ou signaler la conversation.</li>
 * </ul>
 */
@Service
@Transactional
public class MessagerieService {

    public static final int LONGUEUR_MAX = 2000;

    private final MessageRepository messages;
    private final CandidatureRepository candidatures;
    private final UtilisateurRepository utilisateurs;
    private final NotificationRepository notifications;
    private final NotificationService notificationService;
    private ConversationPreferenceRepository preferences;
    private SignalementRepository signalements;
    private AdministrateurRepository administrateurs;
    private TempsReelService tempsReel;

    public static final Set<String> MOTIFS = Set.of("SPAM", "HARCELEMENT", "ARNAQUE", "INAPPROPRIE", "AUTRE");

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setPreferences(ConversationPreferenceRepository preferences) { this.preferences = preferences; }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setSignalements(SignalementRepository signalements) { this.signalements = signalements; }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setAdministrateurs(AdministrateurRepository administrateurs) { this.administrateurs = administrateurs; }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setTempsReel(TempsReelService tempsReel) { this.tempsReel = tempsReel; }

    private SuiviCandidatureService suivi;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setSuivi(SuiviCandidatureService suivi) { this.suivi = suivi; }

    public MessagerieService(MessageRepository messages, CandidatureRepository candidatures,
                             UtilisateurRepository utilisateurs, NotificationRepository notifications,
                             NotificationService notificationService) {
        this.messages = messages;
        this.candidatures = candidatures;
        this.utilisateurs = utilisateurs;
        this.notifications = notifications;
        this.notificationService = notificationService;
    }

    @Transactional(readOnly = true)
    public List<ConversationDto> lister(Long userId) {
        Map<Long, List<Message>> parCandidature = new LinkedHashMap<>();
        for (Message m : messages.findAllForParticipant(userId)) {
            parCandidature.computeIfAbsent(m.getCandidature().getId(), k -> new ArrayList<>()).add(m);
        }
        Map<Long, ConversationPreference> prefs = new HashMap<>();
        if (preferences != null) preferences.findByUserId(userId).forEach(p -> prefs.put(p.getCandidatureId(), p));
        List<ConversationDto> result = new ArrayList<>();
        for (List<Message> fil : parCandidature.values()) {
            Message dernier = fil.get(0); // tri décroissant : le premier est le plus récent
            Candidature c = dernier.getCandidature();
            long nonLus = fil.stream().filter(m -> !m.isLu() && !m.getExpediteur().getId().equals(userId)).count();
            boolean recruteurAEcrit = fil.stream().anyMatch(m -> estRecruteur(c, m.getExpediteur().getId()));
            result.add(resume(c, userId, dernier, nonLus, recruteurAEcrit, prefs.get(c.getId())));
        }
        // Conversations épinglées en tête, puis de la plus récente à la plus ancienne.
        result.sort(Comparator.comparing((ConversationDto d) -> !d.epinglee())
                .thenComparing(ConversationDto::dateDernierMessage, Comparator.nullsLast(Comparator.reverseOrder())));
        return result;
    }

    public ConversationDetailDto ouvrir(Long candidatureId, Long userId) {
        Candidature c = candidaturePourParticipant(candidatureId, userId);
        List<Message> fil = messages.findByCandidatureIdOrderByDateEnvoiAsc(candidatureId);
        Message dernier = fil.isEmpty() ? null : fil.get(fil.size() - 1);
        boolean recruteurAEcrit = fil.stream().anyMatch(m -> estRecruteur(c, m.getExpediteur().getId()));
        List<MessageDto> dtos = fil.stream().map(m -> versDto(m, userId)).toList();
        ConversationDetailDto detail = new ConversationDetailDto(resume(c, userId, dernier, 0, recruteurAEcrit, preference(userId, candidatureId)), dtos);
        // Marquage en dernier : la mise à jour groupée ne doit pas détacher les entités utilisées ci-dessus.
        messages.marquerLus(candidatureId, userId);
        return detail;
    }

    public MessageDto envoyer(Long candidatureId, Long userId, String contenu) {
        String texte = contenu == null ? "" : contenu.strip();
        if (texte.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Écrivez un message avant de l'envoyer.");
        if (texte.length() > LONGUEUR_MAX)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le message ne peut pas dépasser " + LONGUEUR_MAX + " caractères.");

        Candidature c = candidaturePourParticipant(candidatureId, userId);
        boolean recruteurAEcrit = messages.existsByCandidatureIdAndExpediteurId(candidatureId, c.getOffre().getRecruteur().getId());
        String raison = raisonFermeture(c, userId, recruteurAEcrit);
        if (raison == null) raison = raisonBlocage(c, userId);
        if (raison != null) throw new ResponseStatusException(HttpStatus.CONFLICT, raison);

        Utilisateur expediteur = utilisateurs.findById(userId).orElseThrow();
        Message m = new Message();
        m.setCandidature(c);
        m.setExpediteur(expediteur);
        m.setContenu(texte);
        Message saved = messages.save(m);

        boolean parRecruteur = estRecruteur(c, userId);
        // Un recruteur qui écrit au candidat a forcément consulté sa candidature.
        if (parRecruteur && c.getStatut() == StatutCandidature.ENVOYEE) {
            c.setStatut(StatutCandidature.VUE);
            if (c.getDateTraitement() == null) c.setDateTraitement(java.time.LocalDateTime.now());
            candidatures.save(c);
            if (suivi != null) suivi.enregistrer(c, StatutCandidature.VUE, SuiviCandidatureService.RECRUTEUR, null);
        }
        Long destinataireId = parRecruteur ? c.getEtudiant().getId() : c.getOffre().getRecruteur().getId();
        ConversationPreference prefDestinataire = preference(destinataireId, c.getId());
        // Un nouveau message fait ressortir une conversation archivée par le destinataire.
        if (prefDestinataire != null && prefDestinataire.isArchivee()) {
            prefDestinataire.setArchivee(false);
            preferences.save(prefDestinataire);
        }
        if (tempsReel != null) tempsReel.message(c.getId(), destinataireId);
        boolean sourdine = prefDestinataire != null && prefDestinataire.isSourdine();
        // Une seule notification non lue par conversation, pour ne pas inonder le destinataire.
        if (!sourdine && !notifications.existsNonLueParCandidature(destinataireId, TypeNotification.NOUVEAU_MESSAGE, c.getId())) {
            String auteur = parRecruteur
                    ? Optional.ofNullable(c.getOffre().getRecruteur().getNomEntreprise()).filter(s -> !s.isBlank()).orElse("le recruteur")
                    : nomComplet(expediteur);
            notificationService.notifier(destinataireId, TypeNotification.NOUVEAU_MESSAGE,
                    "Nouveau message de " + auteur,
                    "À propos de l'offre « " + c.getOffre().getTitre() + " » : " + apercu(texte, 140),
                    "/messages.html?c=" + c.getId(), c.getOffre().getId(), c.getId(), null, null, userId);
        }
        return versDto(saved, userId);
    }

    @Transactional(readOnly = true)
    public long compterNonLus(Long userId) {
        return messages.countNonLus(userId);
    }

    /** Réglages du participant : seuls les champs fournis sont modifiés. */
    public ConversationDto regler(Long candidatureId, Long userId, Boolean epinglee, Boolean sourdine, Boolean archivee, Boolean bloquee) {
        Candidature c = candidaturePourParticipant(candidatureId, userId);
        if (preferences == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Réglages indisponibles.");
        ConversationPreference p = preferences.findByUserIdAndCandidatureId(userId, candidatureId)
                .orElseGet(() -> new ConversationPreference(userId, candidatureId));
        if (epinglee != null) p.setEpinglee(epinglee);
        if (sourdine != null) p.setSourdine(sourdine);
        if (archivee != null) { p.setArchivee(archivee); if (archivee) p.setEpinglee(false); }
        if (bloquee != null) p.setBloquee(bloquee);
        p.setDateModification(java.time.LocalDateTime.now());
        preferences.save(p);
        if (bloquee != null && tempsReel != null) {
            // L'interlocuteur voit immédiatement que la conversation est fermée (ou rouverte).
            Long autre = estRecruteur(c, userId) ? c.getEtudiant().getId() : c.getOffre().getRecruteur().getId();
            tempsReel.message(c.getId(), autre);
        }
        List<Message> fil = messages.findByCandidatureIdOrderByDateEnvoiAsc(candidatureId);
        Message dernier = fil.isEmpty() ? null : fil.get(fil.size() - 1);
        boolean recruteurAEcrit = fil.stream().anyMatch(m -> estRecruteur(c, m.getExpediteur().getId()));
        return resume(c, userId, dernier, 0, recruteurAEcrit, p);
    }

    /** Signalement transmis aux administrateurs ; un seul signalement en attente par auteur et conversation. */
    public Map<String, String> signaler(Long candidatureId, Long userId, String motif, String details) {
        Candidature c = candidaturePourParticipant(candidatureId, userId);
        if (signalements == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Signalement indisponible.");
        String m = motif == null ? "" : motif.strip().toUpperCase(Locale.ROOT);
        if (!MOTIFS.contains(m)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisissez le motif du signalement.");
        String texte = details == null ? null : details.strip();
        if (texte != null && texte.length() > 1000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La description ne peut pas dépasser 1000 caractères.");
        boolean dejaSignale = signalements.findAllByOrderByTraiteAscDateCreationDesc().stream()
                .anyMatch(s -> !s.isTraite() && s.getAuteurId().equals(userId) && s.getCandidatureId().equals(candidatureId));
        if (dejaSignale) return Map.of("message", "Vous avez déjà signalé cette conversation : l'équipe de modération l'examine.");
        Long autre = estRecruteur(c, userId) ? c.getEtudiant().getId() : c.getOffre().getRecruteur().getId();
        Signalement s = new Signalement();
        s.setAuteurId(userId);
        s.setSignaleId(autre);
        s.setCandidatureId(candidatureId);
        s.setMotif(m);
        s.setDetails(texte == null || texte.isEmpty() ? null : texte);
        s.setDateCreation(java.time.LocalDateTime.now());
        signalements.save(s);
        if (administrateurs != null) {
            for (var admin : administrateurs.findAll()) {
                if (!admin.isActive()) continue;
                notificationService.notifier(admin.getId(), TypeNotification.SIGNALEMENT, "Conversation signalée",
                        "Motif : " + libelleMotif(m) + " — offre « " + c.getOffre().getTitre() + " ».",
                        "/admin-moderation.html#signalements", c.getOffre().getId(), c.getId(), null, null, userId);
            }
        }
        return Map.of("message", "Merci, votre signalement a été transmis à l'équipe de modération.");
    }

    public static String libelleMotif(String motif) {
        return switch (motif) {
            case "SPAM" -> "spam ou démarchage";
            case "HARCELEMENT" -> "harcèlement ou propos insultants";
            case "ARNAQUE" -> "arnaque ou demande d'argent";
            case "INAPPROPRIE" -> "contenu inapproprié";
            default -> "autre";
        };
    }

    private ConversationPreference preference(Long userId, Long candidatureId) {
        if (preferences == null || userId == null) return null;
        return preferences.findByUserIdAndCandidatureId(userId, candidatureId).orElse(null);
    }

    /** Blocage par l'un ou l'autre participant : plus aucun message ne peut être envoyé. */
    private String raisonBlocage(Candidature c, Long userId) {
        ConversationPreference moi = preference(userId, c.getId());
        if (moi != null && moi.isBloquee()) return "Vous avez bloqué ce contact. Débloquez-le pour lui écrire.";
        Utilisateur autre = estRecruteur(c, userId) ? c.getEtudiant() : c.getOffre().getRecruteur();
        ConversationPreference lui = autre == null ? null : preference(autre.getId(), c.getId());
        if (lui != null && lui.isBloquee()) return "Votre interlocuteur ne souhaite plus échanger dans cette conversation.";
        return null;
    }

    // ------------------------------------------------------------------

    private Candidature candidaturePourParticipant(Long candidatureId, Long userId) {
        Candidature c = candidatures.findById(candidatureId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation introuvable."));
        boolean participant = c.getEtudiant().getId().equals(userId) || estRecruteur(c, userId);
        if (!participant) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne participez pas à cette conversation.");
        return c;
    }

    private static boolean estRecruteur(Candidature c, Long userId) {
        return c.getOffre().getRecruteur() != null && c.getOffre().getRecruteur().getId().equals(userId);
    }

    private static String raisonFermeture(Candidature c, Long userId, boolean recruteurAEcrit) {
        if (c.getStatut() == StatutCandidature.RETIREE) return "Le candidat a retiré sa candidature : la conversation est fermée.";
        if (c.getStatut() == StatutCandidature.REFUSEE) return "Cette candidature n'a pas été retenue : la conversation est fermée.";
        Utilisateur autre = estRecruteur(c, userId) ? c.getEtudiant() : c.getOffre().getRecruteur();
        if (autre == null || !autre.isActive()) return "Ce compte n'est plus actif.";
        if (!estRecruteur(c, userId) && !recruteurAEcrit)
            return "Le recruteur n'a pas encore pris contact. Vous pourrez lui répondre dès son premier message.";
        return null;
    }

    private ConversationDto resume(Candidature c, Long userId, Message dernier, long nonLus, boolean recruteurAEcrit, ConversationPreference pref) {
        boolean recruteur = estRecruteur(c, userId);
        var r = c.getOffre().getRecruteur();
        String entreprise = r != null && r.getNomEntreprise() != null ? r.getNomEntreprise() : "";
        Utilisateur autre = recruteur ? c.getEtudiant() : r;
        String detail = recruteur
                ? Optional.ofNullable(c.getEtudiant().getFiliere()).filter(s -> !s.isBlank()).orElse("Candidat")
                : (entreprise.isBlank() ? "Recruteur" : "Recruteur · " + entreprise);
        String raison = raisonFermeture(c, userId, recruteurAEcrit);
        if (raison == null) raison = raisonBlocage(c, userId);
        ConversationPreference sienne = autre == null ? null : preference(autre.getId(), c.getId());
        return new ConversationDto(
                c.getId(), c.getOffre().getId(), c.getOffre().getTitre(), entreprise,
                autre != null ? autre.getId() : null, autre != null ? nomComplet(autre) : "Compte supprimé", detail,
                c.getStatut(),
                dernier != null ? apercu(dernier.getContenu(), 120) : null,
                dernier != null ? dernier.getDateEnvoi() : null,
                dernier != null && dernier.getExpediteur().getId().equals(userId),
                nonLus, raison == null, raison,
                pref != null && pref.isEpinglee(), pref != null && pref.isSourdine(), pref != null && pref.isArchivee(),
                pref != null && pref.isBloquee(), sienne != null && sienne.isBloquee());
    }

    private static MessageDto versDto(Message m, Long userId) {
        return new MessageDto(m.getId(), m.getExpediteur().getId(), m.getExpediteur().getId().equals(userId),
                m.getContenu(), m.getDateEnvoi(), m.isLu());
    }

    private static String nomComplet(Utilisateur u) {
        String nom = ((u.getPrenom() == null ? "" : u.getPrenom()) + " " + (u.getNom() == null ? "" : u.getNom())).strip();
        return nom.isEmpty() ? "Utilisateur" : nom;
    }

    private static String apercu(String texte, int max) {
        String t = texte.replaceAll("\\s+", " ").strip();
        return t.length() <= max ? t : t.substring(0, max - 1) + "…";
    }
}

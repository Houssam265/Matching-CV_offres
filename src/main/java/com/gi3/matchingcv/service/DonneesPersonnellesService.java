package com.gi3.matchingcv.service;

import com.gi3.matchingcv.event.OffreClotureeEvent;
import com.gi3.matchingcv.model.*;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.model.enums.StatutOffre;
import com.gi3.matchingcv.security.Passwords;
import org.springframework.context.ApplicationEventPublisher;
import com.gi3.matchingcv.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Données personnelles du compte connecté (RGPD) :
 * <ul>
 *   <li>export complet au format JSON (droit d'accès et à la portabilité) ;</li>
 *   <li>effacement des documents et données personnelles liées lors de la suppression du compte.</li>
 * </ul>
 * L'historique des candidatures reste consultable par les recruteurs, sous un nom anonymisé.
 */
@Service
@Transactional
public class DonneesPersonnellesService {

    private final UtilisateurRepository utilisateurs;
    private final AccountProfileRepository profils;
    private final AccountDocumentRepository documents;
    private final AccountPhotoRepository photos;
    private final AccountTokenRepository jetons;
    private final ProjetRepository projets;
    private final ExperienceProfessionnelleRepository experiences;
    private final CertificationRepository certifications;
    private final CandidatureRepository candidatures;
    private final CandidatureEvenementRepository evenements;
    private final CandidatureCvRepository cvsEnvoyes;
    private final SavedOfferRepository offresEnregistrees;
    private final OffreRepository offres;
    private final MessageRepository messages;
    private final NotificationRepository notifications;
    private final ConversationPreferenceRepository preferences;
    private final ApplicationEventPublisher evenementsApplication;

    private static final Set<StatutCandidature> EN_COURS =
            EnumSet.of(StatutCandidature.ENVOYEE, StatutCandidature.VUE, StatutCandidature.ENTRETIEN);

    public DonneesPersonnellesService(UtilisateurRepository utilisateurs, AccountProfileRepository profils,
                                      AccountDocumentRepository documents, AccountPhotoRepository photos,
                                      AccountTokenRepository jetons, ProjetRepository projets,
                                      ExperienceProfessionnelleRepository experiences, CertificationRepository certifications,
                                      CandidatureRepository candidatures, CandidatureEvenementRepository evenements,
                                      CandidatureCvRepository cvsEnvoyes, SavedOfferRepository offresEnregistrees,
                                      OffreRepository offres, MessageRepository messages,
                                      NotificationRepository notifications, ConversationPreferenceRepository preferences,
                                      ApplicationEventPublisher evenementsApplication) {
        this.utilisateurs = utilisateurs;
        this.profils = profils;
        this.documents = documents;
        this.photos = photos;
        this.jetons = jetons;
        this.projets = projets;
        this.experiences = experiences;
        this.certifications = certifications;
        this.candidatures = candidatures;
        this.evenements = evenements;
        this.cvsEnvoyes = cvsEnvoyes;
        this.offresEnregistrees = offresEnregistrees;
        this.offres = offres;
        this.messages = messages;
        this.notifications = notifications;
        this.preferences = preferences;
        this.evenementsApplication = evenementsApplication;
    }

    // ------------------------------------------------------------------ Export

    /** Toutes les données du compte, lisibles par un humain comme par un autre service. */
    @Transactional(readOnly = true)
    public Map<String, Object> exporter(Long userId) {
        Utilisateur u = utilisateurs.findById(userId).orElseThrow();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("application", "MatchingCV");
        data.put("dateExport", LocalDateTime.now());
        data.put("compte", champs(
                "id", u.getId(),
                "prenom", u.getPrenom(),
                "nom", u.getNom(),
                "email", u.getEmail(),
                "emailVerifie", Boolean.TRUE.equals(u.getEmailVerified()),
                "role", u.getRole(),
                "dateInscription", u.getDateInscription(),
                "notificationsActivees", !Boolean.FALSE.equals(u.getNotificationsEnabled())));
        profils.findById(userId).ifPresent(p -> data.put("profil", champs(
                "titre", p.getHeadline(),
                "presentation", p.getBiography(),
                "disponibilite", p.getAvailability(),
                "emailDeContact", p.getContactEmail(),
                "telephone", p.getTelephone(),
                "ville", p.getVille(),
                "linkedin", p.getProfessionalUrl(),
                "github", p.getGithubUrl(),
                "portfolio", p.getPortfolioUrl(),
                "periodeDeFormation", p.getFormationPeriode(),
                "langues", p.getLangues(),
                "centresInteret", p.getInterets(),
                "emailsCandidatures", p.getEmailCandidatures(),
                "emailsDecisions", p.getEmailDecisions(),
                "emailsMessages", p.getEmailMessages())));

        if (u instanceof Etudiant e) {
            data.put("formation", champs("filiere", e.getFiliere(), "etablissement", e.getEtablissement()));
            data.put("competencesDeclarees", noms(e.getCompetences()));
            data.put("projets", projets.findByEtudiantId(userId).stream().map(p -> champs(
                    "titre", p.getTitre(),
                    "description", p.getDescription(),
                    "competences", noms(p.getCompetences()))).toList());
            data.put("experiences", experiences.findByEtudiantId(userId).stream().map(x -> champs(
                    "poste", x.getPoste(),
                    "entreprise", x.getEntreprise(),
                    "debut", x.getDateDebut(),
                    "fin", x.getDateFin(),
                    "competences", noms(x.getCompetences()))).toList());
            data.put("certifications", certifications.findByEtudiantIdOrderByDateObtentionDesc(userId).stream().map(c -> champs(
                    "nom", c.getNom(),
                    "organisme", c.getOrganisme(),
                    "dateObtention", c.getDateObtention(),
                    "dateExpiration", c.getDateExpiration(),
                    "identifiant", c.getIdentifiant(),
                    "lienDeVerification", c.getUrlVerification(),
                    "justificatif", c.getJustificatifNom(),
                    "competences", noms(c.getCompetences()))).toList());
            data.put("cvDepose", documents.existsById(userId));
            data.put("candidatures", candidatures.findByEtudiantIdOrderByDateCandidatureDesc(userId).stream().map(c -> champs(
                    "offre", c.getOffre().getTitre(),
                    "entreprise", c.getOffre().getRecruteur().getNomEntreprise(),
                    "date", c.getDateCandidature(),
                    "statut", c.getStatut(),
                    "score", c.getScore(),
                    "messageEnvoye", c.getMessage(),
                    "reponseDuRecruteur", c.getMessageRecruteur(),
                    "historique", evenements.findByCandidatureIdOrderByDateEvenementAscIdAsc(c.getId()).stream()
                            .map(ev -> champs("date", ev.getDateEvenement(), "statut", ev.getStatut(), "par", ev.getActeur(),
                                    "commentaire", ev.getCommentaire())).toList())).toList());
            data.put("offresEnregistrees", offresEnregistrees.findByUserIdOrderBySavedAtDesc(userId).stream()
                    .map(s -> offres.findById(s.getOfferId()).map(o -> champs("offre", o.getTitre(), "enregistreeLe", s.getSavedAt())).orElse(null))
                    .filter(Objects::nonNull).toList());
        }
        if (u instanceof Recruteur r) {
            data.put("entreprise", champs(
                    "nom", r.getNomEntreprise(),
                    "secteur", r.getSecteurActivite(),
                    "ville", r.getVille(),
                    "siteWeb", r.getSiteWeb(),
                    "presentation", r.getDescriptionEntreprise()));
            data.put("offres", offres.findByRecruteurIdOrderByDatePublicationDesc(userId).stream().map(o -> champs(
                    "titre", o.getTitre(),
                    "domaine", o.getDomaine(),
                    "lieu", o.getLocalisation(),
                    "contrat", o.getTypeContrat(),
                    "statut", o.getStatut(),
                    "publieeLe", o.getDatePublication(),
                    "dateLimite", o.getDateLimite(),
                    "description", o.getDescription())).toList());
        }
        data.put("messagesEnvoyes", messages.findAllForParticipant(userId).stream()
                .filter(m -> m.getExpediteur() != null && userId.equals(m.getExpediteur().getId()))
                .map(m -> champs("date", m.getDateEnvoi(), "offre", m.getCandidature().getOffre().getTitre(), "contenu", m.getContenu()))
                .toList());
        data.put("notifications", notifications.findByDestinataireIdOrderByDateCreationDesc(userId).stream()
                .map(n -> champs("date", n.getDateCreation(), "titre", n.getTitre(), "message", n.getMessage(), "lue", n.isLue()))
                .toList());
        return data;
    }

    // ------------------------------------------------------------------ Effacement

    /**
     * Efface les documents et données personnelles rattachés au compte : profil, CV déposé, photo,
     * certifications et justificatifs, copies du CV envoyées aux recruteurs, offres enregistrées,
     * réglages de conversation et liens de récupération en cours.
     */
    public void effacer(Utilisateur u) {
        Long id = u.getId();
        profils.deleteById(id);
        documents.deleteById(id);
        photos.deleteById(id);
        jetons.deleteByUserIdAndPurpose(id, "RESET");
        jetons.deleteByUserIdAndPurpose(id, "VERIFY");
        jetons.deleteByUserIdAndPurpose(id, "CODE");
        jetons.deleteByUserIdAndPurpose(id, "RESET_CODE");
        if (u instanceof Etudiant) {
            certifications.deleteAll(certifications.findByEtudiantIdOrderByDateObtentionDesc(id));
            candidatures.findByEtudiantIdOrderByDateCandidatureDesc(id).forEach(c -> cvsEnvoyes.deleteById(c.getId()));
        }
        offresEnregistrees.deleteAll(offresEnregistrees.findByUserIdOrderBySavedAtDesc(id));
        preferences.deleteAll(preferences.findByUserId(id));
    }

    /**
     * Suppression d'un compte, à la demande de l'utilisateur ou de l'administration :
     * l'activité en cours est fermée (candidatures retirées, offres clôturées et candidats prévenus),
     * les données personnelles sont effacées et les coordonnées anonymisées. Les sessions ouvertes
     * deviennent invalides. L'historique des candidatures reste visible des recruteurs, sans nom.
     */
    public void supprimerCompte(Utilisateur u) {
        fermerActivite(u);
        effacer(u);
        u.setActive(false);
        u.setSecurityVersion(u.getSecurityVersion() + 1);
        u.setNom("Compte supprimé");
        u.setPrenom("");
        u.setEmail("deleted-" + UUID.randomUUID() + "@invalid.local");
        u.setMotDePasse(Passwords.hash(UUID.randomUUID().toString()));
        utilisateurs.save(u);
    }

    /** Vrai pour un compte déjà supprimé (adresse anonymisée). */
    public static boolean supprime(Utilisateur u) {
        return u.getEmail() != null && u.getEmail().endsWith("@invalid.local");
    }

    private void fermerActivite(Utilisateur u) {
        var now = LocalDateTime.now();
        if (u.getRole() == Role.ETUDIANT) {
            for (var c : candidatures.findByEtudiantIdAndStatutIn(u.getId(), EN_COURS)) {
                c.setStatut(StatutCandidature.RETIREE);
                if (c.getDateTraitement() == null) c.setDateTraitement(now);
            }
        } else if (u.getRole() == Role.RECRUTEUR) {
            for (var o : offres.findByRecruteurIdOrderByDatePublicationDesc(u.getId())) {
                if (o.getStatut() != StatutOffre.ACTIVE) continue;
                o.setStatut(StatutOffre.CLOTUREE);
                var ids = candidatures.findByOffreIdAndStatutIn(o.getId(), EN_COURS).stream()
                        .map(c -> c.getEtudiant().getId()).distinct().toList();
                if (!ids.isEmpty()) evenementsApplication.publishEvent(new OffreClotureeEvent(o.getId(), o.getTitre(), ids));
            }
        }
    }

    // ------------------------------------------------------------------

    /** Paires clé / valeur dans l'ordre donné ; les valeurs vides sont omises. */
    private static Map<String, Object> champs(Object... paires) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < paires.length; i += 2) {
            Object v = paires[i + 1];
            if (v == null || (v instanceof String s && s.isBlank())) continue;
            m.put(String.valueOf(paires[i]), v instanceof Enum<?> en ? en.name() : v);
        }
        return m;
    }

    private static List<String> noms(Collection<Competence> competences) {
        return competences == null ? List.of() : competences.stream().map(Competence::getNom).filter(Objects::nonNull).sorted(String.CASE_INSENSITIVE_ORDER).toList();
    }
}

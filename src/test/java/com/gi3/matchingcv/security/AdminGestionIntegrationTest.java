package com.gi3.matchingcv.security;

import com.gi3.matchingcv.model.*;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.model.enums.StatutOffre;
import com.gi3.matchingcv.model.enums.TypeNotification;
import com.gi3.matchingcv.repository.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Actions de l'administration : suppression d'un compte et d'une offre, annonces, statistiques.
 * Emails de décision envoyés au candidat. Sans transaction de test : les emails partent après validation.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:admingestion;MODE=MySQL;DB_CLOSE_DELAY=-1", "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect", "app.seed.competences=false",
        "app.mail.from=MatchingCV <noreply@example.com>"})
@AutoConfigureMockMvc
class AdminGestionIntegrationTest {

    private static final AtomicInteger SEQ = new AtomicInteger();

    @Autowired MockMvc mvc;
    @Autowired EtudiantRepository etudiants;
    @Autowired RecruteurRepository recruteurs;
    @Autowired AdministrateurRepository administrateurs;
    @Autowired UtilisateurRepository utilisateurs;
    @Autowired OffreRepository offres;
    @Autowired CandidatureRepository candidatures;
    @Autowired MessageRepository messages;
    @Autowired SignalementRepository signalements;
    @Autowired NotificationRepository notifications;
    @Autowired SavedOfferRepository enregistrees;
    @MockBean JavaMailSender mail;

    private static String email(String prefixe) {
        return prefixe + SEQ.incrementAndGet() + "@example.com";
    }

    private Administrateur admin() {
        Administrateur a = new Administrateur();
        a.setEmail(email("admin"));
        a.setPrenom("Ada");
        a.setNom("Admin");
        a.setRole(Role.ADMIN);
        a.setMotDePasse(Passwords.hash("password-long-123"));
        return administrateurs.saveAndFlush(a);
    }

    private Etudiant etudiant() {
        Etudiant e = new Etudiant();
        e.setEmail(email("etudiant"));
        e.setPrenom("Lina");
        e.setNom("Haddad");
        e.setRole(Role.ETUDIANT);
        e.setMotDePasse(Passwords.hash("password-long-123"));
        return etudiants.saveAndFlush(e);
    }

    private Recruteur recruteur() {
        Recruteur r = new Recruteur();
        r.setEmail(email("recruteur"));
        r.setPrenom("Sami");
        r.setNom("Benali");
        r.setNomEntreprise("Atlas Tech");
        r.setRole(Role.RECRUTEUR);
        r.setMotDePasse(Passwords.hash("password-long-123"));
        return recruteurs.saveAndFlush(r);
    }

    private Offre offre(Recruteur r) {
        Offre o = new Offre();
        o.setTitre("Développeur Java");
        o.setDescription("Stage de fin d'études");
        o.setDomaine("Informatique");
        o.setStatut(StatutOffre.ACTIVE);
        o.setDatePublication(LocalDateTime.now());
        o.setRecruteur(r);
        return offres.saveAndFlush(o);
    }

    private Candidature candidature(Etudiant e, Offre o) {
        Candidature c = new Candidature();
        c.setEtudiant(e);
        c.setOffre(o);
        c.setStatut(StatutCandidature.ENVOYEE);
        c.setDateCandidature(LocalDateTime.now());
        c.setScore(72.0);
        return candidatures.saveAndFlush(c);
    }

    private static RequestPostProcessor connecte(Utilisateur u) {
        var principal = new AccountPrincipal(u.getId(), u.getRole(), u.getSecurityVersion());
        return authentication(UsernamePasswordAuthenticationToken.authenticated(principal, null,
                List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole().name()))));
    }

    /** Emails envoyés à cette adresse ; l'envoi est asynchrone, on l'attend jusqu'à 5 secondes. */
    private List<SimpleMailMessage> emailsEnvoyesA(String adresse) throws InterruptedException {
        List<SimpleMailMessage> recus = List.of();
        for (int i = 0; i < 50 && recus.isEmpty(); i++) {
            if (i > 0) Thread.sleep(100);
            recus = mockingDetails(mail).getInvocations().stream()
                    .flatMap(inv -> java.util.Arrays.stream(inv.getArguments()))
                    .filter(SimpleMailMessage.class::isInstance).map(SimpleMailMessage.class::cast)
                    .filter(m -> m.getTo() != null && List.of(m.getTo()).contains(adresse))
                    .toList();
        }
        return recus;
    }

    // ------------------------------------------------------------------ Comptes

    @Test
    void adminSupprimeUnCompteCandidat() throws Exception {
        Administrateur admin = admin();
        Etudiant e = etudiant();
        String adresse = e.getEmail();

        mvc.perform(delete("/api/admin/utilisateurs/" + e.getId()).with(csrf()).with(connecte(admin)))
                .andExpect(status().isOk());

        Utilisateur apres = utilisateurs.findById(e.getId()).orElseThrow();
        assertThat(apres.isActive()).isFalse();
        assertThat(apres.getEmail()).endsWith("@invalid.local");
        assertThat(apres.getSecurityVersion()).isGreaterThan(e.getSecurityVersion());
        mvc.perform(get("/api/admin/utilisateurs").with(connecte(admin)))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString(adresse))))
                .andExpect(content().string(not(containsString("\"id\":" + e.getId() + ","))));
    }

    @Test
    void adminNeSupprimeNiSonCompteNiUnAutreAdmin() throws Exception {
        Administrateur admin = admin();
        Administrateur autre = admin();
        mvc.perform(delete("/api/admin/utilisateurs/" + admin.getId()).with(csrf()).with(connecte(admin)))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/utilisateurs/" + autre.getId()).with(csrf()).with(connecte(admin)))
                .andExpect(status().isConflict());
        assertThat(utilisateurs.findById(autre.getId()).orElseThrow().isActive()).isTrue();
    }

    @Test
    void seulUnAdminPeutSupprimer() throws Exception {
        Etudiant e = etudiant();
        Recruteur r = recruteur();
        Offre o = offre(r);
        mvc.perform(delete("/api/admin/utilisateurs/" + r.getId()).with(csrf()).with(connecte(e)))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/admin/offres/" + o.getId()).with(csrf()).with(connecte(r)))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/annonces").with(csrf()).with(connecte(r)).contentType("application/json")
                        .content("{\"cible\":\"TOUS\",\"titre\":\"x\",\"message\":\"y\"}"))
                .andExpect(status().isForbidden());
    }

    // ------------------------------------------------------------------ Offres

    @Test
    void supprimerUneOffreEffaceSesCandidaturesEtPrevientLesConcernes() throws Exception {
        Administrateur admin = admin();
        Recruteur r = recruteur();
        Etudiant e = etudiant();
        Offre o = offre(r);
        Candidature c = candidature(e, o);

        Message m = new Message();
        m.setCandidature(c);
        m.setExpediteur(e);
        m.setContenu("Bonjour, je suis disponible.");
        m.setDateEnvoi(LocalDateTime.now());
        messages.saveAndFlush(m);
        Signalement s = new Signalement();
        s.setAuteurId(e.getId());
        s.setSignaleId(r.getId());
        s.setCandidatureId(c.getId());
        s.setMotif("SPAM");
        s.setDateCreation(LocalDateTime.now());
        signalements.saveAndFlush(s);
        SavedOffer so = new SavedOffer();
        so.setUserId(e.getId());
        so.setOfferId(o.getId());
        enregistrees.saveAndFlush(so);

        mvc.perform(delete("/api/admin/offres/" + o.getId()).with(csrf()).with(connecte(admin))
                        .contentType("application/json").content("{\"motif\":\"Offre frauduleuse\"}"))
                .andExpect(status().isOk());

        assertThat(offres.findById(o.getId())).isEmpty();
        assertThat(candidatures.findById(c.getId())).isEmpty();
        assertThat(messages.findById(m.getId())).isEmpty();
        assertThat(signalements.findById(s.getId())).isEmpty();
        assertThat(enregistrees.existsByUserIdAndOfferId(e.getId(), o.getId())).isFalse();
        assertThat(notifications.findByDestinataireIdOrderByDateCreationDesc(r.getId()))
                .anySatisfy(n -> assertThat(n.getMessage()).contains("Développeur Java").contains("Offre frauduleuse"));
        assertThat(notifications.findByDestinataireIdOrderByDateCreationDesc(e.getId()))
                .anySatisfy(n -> assertThat(n.getTitre()).isEqualTo("Offre retirée"));

        mvc.perform(delete("/api/admin/offres/" + o.getId()).with(csrf()).with(connecte(admin)))
                .andExpect(status().isNotFound());
    }

    // ------------------------------------------------------------------ Annonces

    @Test
    void annonceAuxCandidatsDansLApplicationEtParEmail() throws Exception {
        Administrateur admin = admin();
        Etudiant e = etudiant();
        Recruteur r = recruteur();

        mvc.perform(post("/api/admin/annonces").with(csrf()).with(connecte(admin)).contentType("application/json")
                        .content("{\"cible\":\"ETUDIANT\",\"titre\":\"Forum des stages\",\"message\":\"Rendez-vous jeudi.\","
                                + "\"lien\":\"/offres-recommandees.html\",\"application\":true,\"email\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value(containsString("destinataire")));

        assertThat(notifications.findByDestinataireIdOrderByDateCreationDesc(e.getId()))
                .anySatisfy(n -> {
                    assertThat(n.getType()).isEqualTo(TypeNotification.ANNONCE);
                    assertThat(n.getTitre()).isEqualTo("Forum des stages");
                });
        assertThat(notifications.findByDestinataireIdOrderByDateCreationDesc(r.getId()))
                .noneSatisfy(n -> assertThat(n.getType()).isEqualTo(TypeNotification.ANNONCE));
        assertThat(emailsEnvoyesA(e.getEmail()))
                .anySatisfy(mail -> {
                    assertThat(mail.getSubject()).contains("Forum des stages");
                    assertThat(mail.getText()).contains("Rendez-vous jeudi.").contains("/offres-recommandees.html");
                });
    }

    @Test
    void annonceAUnUtilisateurPrecisEtLiensExternesRefuses() throws Exception {
        Administrateur admin = admin();
        Recruteur r = recruteur();
        mvc.perform(post("/api/admin/annonces").with(csrf()).with(connecte(admin)).contentType("application/json")
                        .content("{\"cible\":\"UTILISATEUR\",\"utilisateurId\":" + r.getId() + ",\"titre\":\"Votre offre\","
                                + "\"message\":\"Merci de préciser le salaire.\",\"application\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.destinataires").value(1));
        assertThat(notifications.findByDestinataireIdOrderByDateCreationDesc(r.getId()))
                .anySatisfy(n -> assertThat(n.getType()).isEqualTo(TypeNotification.ANNONCE));

        mvc.perform(post("/api/admin/annonces").with(csrf()).with(connecte(admin)).contentType("application/json")
                        .content("{\"cible\":\"TOUS\",\"titre\":\"Piège\",\"message\":\"Cliquez\",\"lien\":\"https://exemple.net\",\"application\":true}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/admin/annonces").with(csrf()).with(connecte(admin)).contentType("application/json")
                        .content("{\"cible\":\"TOUS\",\"titre\":\"Sans canal\",\"message\":\"x\",\"application\":false,\"email\":false}"))
                .andExpect(status().isBadRequest());
    }

    // ------------------------------------------------------------------ Décisions par email

    @Test
    void acceptationEnvoyeeParEmailAuCandidatAvecLeMessageDuRecruteur() throws Exception {
        Recruteur r = recruteur();
        Etudiant e = etudiant();
        Candidature c = candidature(e, offre(r));

        mvc.perform(patch("/api/candidatures/" + c.getId() + "/statut").param("recruteurId", r.getId().toString())
                        .with(csrf()).with(connecte(r)).contentType("application/json")
                        .content("{\"statut\":\"ACCEPTEE\",\"message\":\"Bienvenue dans l'équipe !\"}"))
                .andExpect(status().isOk());

        assertThat(emailsEnvoyesA(e.getEmail()))
                .anySatisfy(mail -> {
                    assertThat(mail.getSubject()).contains("Candidature acceptée").contains("Développeur Java");
                    assertThat(mail.getText()).contains("Atlas Tech").contains("Bienvenue dans l'équipe !");
                });
    }

    @Test
    void refusEtEntretienSontAussiEnvoyesParEmail() throws Exception {
        Recruteur r = recruteur();
        Etudiant refuse = etudiant();
        Etudiant retenu = etudiant();
        Offre o = offre(r);
        Candidature c1 = candidature(refuse, o);
        Candidature c2 = candidature(retenu, o);

        mvc.perform(patch("/api/candidatures/" + c1.getId() + "/statut").param("recruteurId", r.getId().toString())
                        .with(csrf()).with(connecte(r)).contentType("application/json").content("{\"statut\":\"REFUSEE\"}"))
                .andExpect(status().isOk());
        mvc.perform(patch("/api/candidatures/" + c2.getId() + "/statut").param("recruteurId", r.getId().toString())
                        .with(csrf()).with(connecte(r)).contentType("application/json").content("{\"statut\":\"ENTRETIEN\"}"))
                .andExpect(status().isOk());

        assertThat(emailsEnvoyesA(refuse.getEmail()))
                .anySatisfy(mail -> assertThat(mail.getSubject()).contains("Candidature non retenue"));
        assertThat(emailsEnvoyesA(retenu.getEmail()))
                .anySatisfy(mail -> assertThat(mail.getSubject()).contains("Entretien proposé"));
    }

    // ------------------------------------------------------------------ Tableau de bord et signalements

    @Test
    void statistiquesEtSignalementsDisponiblesPourLAdmin() throws Exception {
        Administrateur admin = admin();
        Recruteur r = recruteur();
        Etudiant e = etudiant();
        Candidature c = candidature(e, offre(r));
        Signalement s = new Signalement();
        s.setAuteurId(e.getId());
        s.setSignaleId(r.getId());
        s.setCandidatureId(c.getId());
        s.setMotif("HARCELEMENT");
        s.setDateCreation(LocalDateTime.now());
        signalements.saveAndFlush(s);

        mvc.perform(get("/api/admin/statistiques").with(connecte(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.candidaturesParStatut.ENVOYEE").isNumber())
                .andExpect(jsonPath("$.utilisateursParRole.ETUDIANT").isNumber());
        mvc.perform(get("/api/admin/signalements").with(connecte(admin)))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Développeur Java")));
        mvc.perform(patch("/api/admin/signalements/" + s.getId() + "/traiter").with(csrf()).with(connecte(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.traite").value(true));
    }
}

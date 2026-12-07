package com.gi3.matchingcv.security;

import com.gi3.matchingcv.model.Administrateur;
import com.gi3.matchingcv.model.Certification;
import com.gi3.matchingcv.model.Etudiant;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.repository.AdministrateurRepository;
import com.gi3.matchingcv.repository.CertificationRepository;
import com.gi3.matchingcv.repository.EtudiantRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Cycle de vie d'un compte : sécurité des sessions, mot de passe, export et suppression des données. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:lifecycle;MODE=MySQL;DB_CLOSE_DELAY=-1", "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect", "app.seed.competences=false"})
@AutoConfigureMockMvc
@Transactional
class AccountLifecycleIntegrationTest {

    private static final String MOT_DE_PASSE = "password-long-123";

    @Autowired MockMvc mvc;
    @Autowired EtudiantRepository etudiants;
    @Autowired AdministrateurRepository administrateurs;
    @Autowired CertificationRepository certifications;
    @MockBean JavaMailSender mail;

    private Etudiant etudiant(String email, boolean avecMotDePasse) {
        Etudiant e = new Etudiant();
        e.setEmail(email);
        e.setPrenom("Lina");
        e.setNom("Haddad");
        e.setRole(Role.ETUDIANT);
        e.setMotDePasse(Passwords.hash(avecMotDePasse ? MOT_DE_PASSE : "aleatoire-inconnu-" + email));
        if (!avecMotDePasse) e.setMotDePasseDefini(false);
        return etudiants.saveAndFlush(e);
    }

    private MockHttpSession login(String email, String motDePasse) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/auth/connexion").with(csrf()).contentType("application/json")
                        .content("{\"email\":\"" + email + "\",\"motDePasse\":\"" + motDePasse + "\"}"))
                .andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    /** Session déjà ouverte (ex. compte créé avec Google, sans mot de passe connu). */
    private static RequestPostProcessor connecte(Utilisateur u) {
        var principal = new AccountPrincipal(u.getId(), u.getRole(), u.getSecurityVersion());
        return authentication(UsernamePasswordAuthenticationToken.authenticated(principal, null,
                List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole().name()))));
    }

    @Test
    void exportContientLesDonneesDuCompteEnPieceJointe() throws Exception {
        Etudiant e = etudiant("export@example.com", true);
        Certification c = new Certification();
        c.setEtudiant(e);
        c.setNom("Spring Professional");
        c.setOrganisme("VMware");
        c.setDateObtention(LocalDate.of(2026, 3, 15));
        certifications.saveAndFlush(c);

        var session = login("export@example.com", MOT_DE_PASSE);
        mvc.perform(get("/api/account/export").session(session))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment")))
                .andExpect(header().string("Content-Disposition", containsString(".json")))
                .andExpect(jsonPath("$.compte.email").value("export@example.com"))
                .andExpect(jsonPath("$.certifications[0].nom").value("Spring Professional"))
                .andExpect(jsonPath("$.compte.motDePasse").doesNotExist());
    }

    @Test
    void deconnecterLesAutresAppareilsGardeSeulementLaSessionCourante() throws Exception {
        etudiant("sessions@example.com", true);
        var ordinateur = login("sessions@example.com", MOT_DE_PASSE);
        var telephone = login("sessions@example.com", MOT_DE_PASSE);

        var renouvelee = (MockHttpSession) mvc.perform(post("/api/account/sessions/revoke").session(ordinateur).with(csrf()))
                .andExpect(status().isOk()).andReturn().getRequest().getSession(false);

        mvc.perform(get("/api/account").session(telephone)).andExpect(status().isForbidden());
        mvc.perform(get("/api/account").session(renouvelee)).andExpect(status().isOk());
    }

    @Test
    void compteGoogleChoisitSonPremierMotDePasseSansAncienMotDePasse() throws Exception {
        Etudiant e = etudiant("google@example.com", false);
        mvc.perform(get("/api/account").with(connecte(e))).andExpect(jsonPath("$.motDePasseDefini").value(false));

        mvc.perform(post("/api/account/password").with(connecte(e)).with(csrf()).contentType("application/json")
                        .content("{\"newPassword\":\"nouveau-mot-de-passe\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reconnexion").value(false));

        assertThat(etudiants.findById(e.getId()).orElseThrow().aUnMotDePasse()).isTrue();
        var session = login("google@example.com", "nouveau-mot-de-passe");
        // Désormais, l'ancien mot de passe est exigé pour en changer.
        mvc.perform(post("/api/account/password").session(session).with(csrf()).contentType("application/json")
                        .content("{\"newPassword\":\"encore-un-autre-mdp\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void suppressionEffaceLesDocumentsEtAnonymiseLeCompte() throws Exception {
        Etudiant e = etudiant("supprime@example.com", false);
        Certification c = new Certification();
        c.setEtudiant(e);
        c.setNom("Certification");
        c.setOrganisme("Organisme");
        c.setDateObtention(LocalDate.of(2025, 1, 10));
        c.setJustificatif("%PDF-1.7".getBytes());
        certifications.saveAndFlush(c);

        mvc.perform(delete("/api/account").with(connecte(e)).with(csrf()).contentType("application/json")
                        .content("{\"confirmation\":\"SUPPRIMER\"}"))
                .andExpect(status().isOk());

        Etudiant apres = etudiants.findById(e.getId()).orElseThrow();
        assertThat(apres.isActive()).isFalse();
        assertThat(apres.getEmail()).endsWith("@invalid.local");
        assertThat(certifications.findByEtudiantIdOrderByDateObtentionDesc(e.getId())).isEmpty();
    }

    @Test
    void motDePasseExigePourSupprimerUnCompteQuiEnAUn() throws Exception {
        etudiant("protege@example.com", true);
        var session = login("protege@example.com", MOT_DE_PASSE);
        mvc.perform(delete("/api/account").session(session).with(csrf()).contentType("application/json")
                        .content("{\"confirmation\":\"SUPPRIMER\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/account").session(session)).andExpect(status().isOk());
    }

    @Test
    void unAdministrateurNePeutPasSupprimerSonCompteDepuisLEspaceCompte() throws Exception {
        Administrateur admin = new Administrateur();
        admin.setEmail("admin-test@example.com");
        admin.setPrenom("Admin");
        admin.setNom("Test");
        admin.setRole(Role.ADMIN);
        admin.setMotDePasse(Passwords.hash(MOT_DE_PASSE));
        admin = administrateurs.saveAndFlush(admin);
        mvc.perform(delete("/api/account").with(connecte(admin)).with(csrf()).contentType("application/json")
                        .content("{\"motDePasse\":\"" + MOT_DE_PASSE + "\",\"confirmation\":\"SUPPRIMER\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void emailsDeRecuperationLimitesAUnParMinuteEtParCompte() throws Exception {
        etudiant("bombardement@example.com", true);
        for (int i = 0; i < 3; i++) {
            mvc.perform(post("/api/auth/password-reset/request").with(csrf()).contentType("application/json")
                            .content("{\"email\":\"bombardement@example.com\"}"))
                    .andExpect(status().isOk());
        }
        verify(mail, times(1)).send(any(SimpleMailMessage.class));

        var session = login("bombardement@example.com", MOT_DE_PASSE);
        mvc.perform(post("/api/account/verify-email").session(session).with(csrf())).andExpect(status().isOk());
        mvc.perform(post("/api/account/verify-email").session(session).with(csrf())).andExpect(status().isTooManyRequests());
    }

    @Test
    void verificationDeLEmailParCodeASixChiffres() throws Exception {
        Etudiant e = etudiant("code@example.com", true);
        var session = login("code@example.com", MOT_DE_PASSE);
        mvc.perform(post("/api/account/verify-email").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("c**e@example.com"));

        var capture = org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(capture.capture());
        String code = capture.getValue().getSubject().substring(0, 6);
        assertThat(code).matches("\\d{6}");
        assertThat(capture.getValue().getText()).contains(code).contains("15 minutes");
        String faux = code.equals("000000") ? "111111" : "000000";

        mvc.perform(post("/api/account/verify-email/code").session(session).with(csrf()).contentType("application/json")
                        .content("{\"code\":\"" + faux + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Code incorrect. Encore 4 essais."));
        mvc.perform(post("/api/account/verify-email/code").session(session).with(csrf()).contentType("application/json")
                        .content("{\"code\":\"" + code + "\"}"))
                .andExpect(status().isOk());
        assertThat(etudiants.findById(e.getId()).orElseThrow().getEmailVerified()).isTrue();
        // Adresse déjà vérifiée : plus de nouvel envoi.
        mvc.perform(post("/api/account/verify-email").session(session).with(csrf())).andExpect(status().isConflict());
    }

    @Test
    void codeAnnuleApresCinqErreurs() throws Exception {
        etudiant("essais@example.com", true);
        var session = login("essais@example.com", MOT_DE_PASSE);
        mvc.perform(post("/api/account/verify-email").session(session).with(csrf())).andExpect(status().isOk());
        var capture = org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(capture.capture());
        String code = capture.getValue().getSubject().substring(0, 6);
        String faux = code.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 4; i++) {
            mvc.perform(post("/api/account/verify-email/code").session(session).with(csrf()).contentType("application/json")
                    .content("{\"code\":\"" + faux + "\"}")).andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/account/verify-email/code").session(session).with(csrf()).contentType("application/json")
                        .content("{\"code\":\"" + faux + "\"}"))
                .andExpect(jsonPath("$.message").value("Trop d'essais. Demandez un nouveau code."));
        // Même le bon code ne fonctionne plus.
        mvc.perform(post("/api/account/verify-email/code").session(session).with(csrf()).contentType("application/json")
                        .content("{\"code\":\"" + code + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void miseAJourDuProfilCandidatValideLesChamps() throws Exception {
        Etudiant e = etudiant("profil@example.com", true);
        var session = login("profil@example.com", MOT_DE_PASSE);
        mvc.perform(put("/api/etudiants/" + e.getId()).session(session).with(csrf()).contentType("application/json")
                        .content("{\"prenom\":\"" + "x".repeat(101) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Le prénom ne peut pas dépasser 100 caractères."));
        mvc.perform(put("/api/etudiants/" + e.getId()).session(session).with(csrf()).contentType("application/json")
                        .content("{\"prenom\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Le prénom est obligatoire."));
        mvc.perform(put("/api/etudiants/" + e.getId()).session(session).with(csrf()).contentType("application/json")
                        .content("{\"prenom\":42}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Le prénom doit être un texte."));
    }

    @Test
    void etatDuServiceVerifieLaBaseDeDonnees() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OK"))
                .andExpect(jsonPath("$.database").value("OK"));
    }

    @Test
    void pagesSansScriptIntegreEtFichiersStatiquesRevalides() throws Exception {
        mvc.perform(get("/login.html"))
                .andExpect(header().string("Content-Security-Policy", containsString("script-src 'self' https://challenges.cloudflare.com;")))
                .andExpect(header().string("Content-Security-Policy", not(containsString("script-src 'self' 'unsafe-inline'"))))
                .andExpect(header().string("Cross-Origin-Opener-Policy", "same-origin"));
        mvc.perform(get("/css/theme.css"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", containsString("no-cache")))
                .andExpect(header().string("Cache-Control", not(containsString("no-store"))));
    }

    @Test
    void anciennesPagesRedirigentDefinitivement() throws Exception {
        mvc.perform(get("/profil-etudiant.html"))
                .andExpect(status().isMovedPermanently())
                .andExpect(redirectedUrl("/mon-compte.html"));
        mvc.perform(get("/recruteur-candidats.html?offre=7"))
                .andExpect(status().isMovedPermanently())
                .andExpect(redirectedUrl("/candidats-offre.html?offre=7"));
    }
}

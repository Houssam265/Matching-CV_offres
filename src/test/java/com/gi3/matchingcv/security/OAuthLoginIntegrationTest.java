package com.gi3.matchingcv.security;

import com.gi3.matchingcv.model.Recruteur;
import com.gi3.matchingcv.model.enums.Role;
import com.gi3.matchingcv.repository.RecruteurRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Avec des identifiants Google configurés : bouton actif, redirection et finalisation d'inscription. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:oauth;MODE=MySQL;DB_CLOSE_DELAY=-1", "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect", "app.seed.competences=false",
        "app.oauth.google.client-id=test-client.apps.googleusercontent.com", "app.oauth.google.client-secret=test-secret"})
@AutoConfigureMockMvc
class OAuthLoginIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired OAuthLoginHandler handler;
    @Autowired UtilisateurRepository users;
    @Autowired RecruteurRepository recruteurs;

    private static OAuth2AuthenticationToken googleToken(String email, String given, String family) {
        var principal = new DefaultOAuth2User(
                List.of(new SimpleGrantedAuthority("ROLE_USER")),
                Map.of("sub", "google-123", "email", email, "email_verified", true,
                        "given_name", given, "family_name", family),
                "sub");
        return new OAuth2AuthenticationToken(principal, principal.getAuthorities(), "google");
    }

    @Test
    void googleConfigureRedirigeVersGoogleEnMemorisantLeRole() throws Exception {
        mvc.perform(get("/api/auth/config"))
                .andExpect(jsonPath("$.google").value(true))
                .andExpect(jsonPath("$.github").value(false));

        var result = mvc.perform(get("/oauth2/authorization/google").param("mode", "inscription").param("role", "RECRUTEUR"))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        String location = result.getResponse().getRedirectedUrl();
        assertThat(location).startsWith("https://accounts.google.com/o/oauth2/v2/auth")
                .contains("client_id=test-client.apps.googleusercontent.com")
                .contains("redirect_uri=http://localhost/login/oauth2/code/google");
        var session = result.getRequest().getSession(false);
        assertThat(session).isNotNull();
        assertThat(session.getAttribute(OAuthLoginHandler.MODE)).isEqualTo("inscription");
        assertThat(session.getAttribute(OAuthLoginHandler.ROLE)).isEqualTo(Role.RECRUTEUR);
    }

    @Test
    void retourSansAutorisationValideRenvoieVersLaConnexionAvecUnCode() throws Exception {
        // Seul un code circule dans l'adresse : la page affiche le message correspondant, jamais un texte reçu.
        mvc.perform(get("/login/oauth2/code/google").param("code", "faux").param("state", "inconnu"))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/login.html?oauthError=echec"));
    }

    @Test
    void nouveauCompteDepuisConnexionProposeLeChoixDeRolePuisCreeLeRecruteur() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(OAuthLoginHandler.MODE, "connexion");
        req.setSession(session);
        MockHttpServletResponse res = new MockHttpServletResponse();

        handler.onSuccess(req, res, googleToken("nouveau.recruteur@example.com", "Sara", "Bennani"));
        assertThat(res.getRedirectedUrl()).isEqualTo("/login.html?oauth=role");

        mvc.perform(get("/api/auth/oauth/pending").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pending").value(true))
                .andExpect(jsonPath("$.email").value("nouveau.recruteur@example.com"))
                .andExpect(jsonPath("$.provider").value("google"));

        // Entreprise obligatoire pour un recruteur
        mvc.perform(post("/api/auth/oauth/complete").session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"RECRUTEUR\"}"))
                .andExpect(status().isBadRequest());

        var completed = mvc.perform(post("/api/auth/oauth/complete").session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"RECRUTEUR\",\"nomEntreprise\":\"Atlas Tech\",\"secteurActivite\":\"IT\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("RECRUTEUR"))
                .andExpect(jsonPath("$.next").value("/dashboard-recruteur.html"))
                .andReturn();

        MockHttpSession authSession = (MockHttpSession) completed.getRequest().getSession(false);
        mvc.perform(get("/api/auth/me").session(authSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("nouveau.recruteur@example.com"))
                .andExpect(jsonPath("$.role").value("RECRUTEUR"));

        Recruteur saved = recruteurs.findById(users.findByEmail("nouveau.recruteur@example.com").orElseThrow().getId()).orElseThrow();
        assertThat(saved.getNomEntreprise()).isEqualTo("Atlas Tech");
        assertThat(saved.getEmailVerified()).isTrue();
        assertThat(saved.aUnMotDePasse()).isFalse();
    }

    @Test
    void annulerInscriptionOAuthSupprimeLaSessionEnAttente() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        MockHttpSession session = new MockHttpSession();
        req.setSession(session);
        handler.onSuccess(req, new MockHttpServletResponse(), googleToken("annule@example.com", "Ali", "Tazi"));

        mvc.perform(post("/api/auth/oauth/cancel").session(session).with(csrf()))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/auth/oauth/pending").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pending").value(false));
    }
}

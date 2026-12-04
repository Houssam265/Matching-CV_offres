package com.gi3.matchingcv.security;

import com.gi3.matchingcv.model.enums.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Avec des identifiants Google configurés : bouton actif et redirection vers Google avec l'intention mémorisée. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:oauth;MODE=MySQL;DB_CLOSE_DELAY=-1", "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa", "spring.datasource.password=", "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect", "app.seed.competences=false",
        "app.oauth.google.client-id=test-client.apps.googleusercontent.com", "app.oauth.google.client-secret=test-secret"})
@AutoConfigureMockMvc
class OAuthLoginIntegrationTest {

    @Autowired MockMvc mvc;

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
}

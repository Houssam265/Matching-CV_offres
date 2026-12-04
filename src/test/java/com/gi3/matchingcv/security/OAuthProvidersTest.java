package com.gi3.matchingcv.security;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class OAuthProvidersTest {

    @Test
    void unFournisseurNEstActifQuAvecSonIdentifiantEtSonSecret() {
        assertThat(new OAuthProviders("", "", "", "").enabled()).isFalse();
        assertThat(new OAuthProviders("id-google", "", "", "").enabled()).isFalse();

        OAuthProviders google = new OAuthProviders("id-google", "secret", "", "");
        assertThat(google.has("google")).isTrue();
        assertThat(google.has("github")).isFalse();
        assertThat(google.repository().findByRegistrationId("google").getScopes()).contains("email");

        OAuthProviders deux = new OAuthProviders("id-google", "secret", "id-github", "secret");
        assertThat(deux.has("github")).isTrue();
        assertThat(deux.repository().findByRegistrationId("github").getScopes()).contains("user:email");
    }
}

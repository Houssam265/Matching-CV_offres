package com.gi3.matchingcv.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Fournisseurs de connexion externes configurés dans .env (GOOGLE_CLIENT_ID…, GITHUB_CLIENT_ID…).
 * Un fournisseur sans identifiant n'est pas proposé ; sans aucun fournisseur, la connexion externe est désactivée.
 * URL de retour à déclarer chez Google / GitHub : {PUBLIC_URL}/login/oauth2/code/google (ou /github).
 */
@Component
public class OAuthProviders {

    private final List<ClientRegistration> registrations = new ArrayList<>();

    public OAuthProviders(@Value("${app.oauth.google.client-id:}") String googleId,
                          @Value("${app.oauth.google.client-secret:}") String googleSecret,
                          @Value("${app.oauth.github.client-id:}") String githubId,
                          @Value("${app.oauth.github.client-secret:}") String githubSecret) {
        if (!googleId.isBlank() && !googleSecret.isBlank()) {
            registrations.add(CommonOAuth2Provider.GOOGLE.getBuilder("google")
                    .clientId(googleId.strip()).clientSecret(googleSecret.strip())
                    .scope("openid", "profile", "email").build());
        }
        if (!githubId.isBlank() && !githubSecret.isBlank()) {
            registrations.add(CommonOAuth2Provider.GITHUB.getBuilder("github")
                    .clientId(githubId.strip()).clientSecret(githubSecret.strip())
                    .scope("read:user", "user:email").build());
        }
    }

    public boolean enabled() {
        return !registrations.isEmpty();
    }

    public boolean has(String id) {
        return registrations.stream().anyMatch(r -> r.getRegistrationId().equals(id));
    }

    public ClientRegistrationRepository repository() {
        return new InMemoryClientRegistrationRepository(registrations);
    }
}

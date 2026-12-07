package com.gi3.matchingcv.security;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.header.writers.StaticHeadersWriter;

/**
 * Sécurité HTTP : sessions serveur, CSRF, contrôle d'accès « refus par défaut » de l'API ({@link ResourceAccess})
 * et en-têtes de sécurité. Aucun script intégré n'est autorisé dans les pages : tout le JavaScript est servi
 * par le site lui-même (et Cloudflare Turnstile sur les pages de connexion).
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    static final String CONTENT_SECURITY_POLICY = String.join("; ",
            "default-src 'self'",
            // challenges.cloudflare.com : widget anti-robot Cloudflare Turnstile (pages de connexion)
            "script-src 'self' https://challenges.cloudflare.com",
            "frame-src https://challenges.cloudflare.com",
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self' data:",
            "img-src 'self' data: blob:",
            "connect-src 'self' https://challenges.cloudflare.com",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'");

    @Bean
    SecurityFilterChain security(HttpSecurity http, ResourceAccess access,
                                 ObjectProvider<OAuthProviders> oauthProvider,
                                 ObjectProvider<OAuthLoginHandler> oauthHandlerProvider) throws Exception {
        OAuthProviders oauth = oauthProvider.getIfAvailable();
        OAuthLoginHandler oauthHandler = oauthHandlerProvider.getIfAvailable();
        http.addFilterBefore(new AccountRateLimitFilter(), CsrfFilter.class);

        // Connexion avec Google / GitHub, seulement si au moins un fournisseur est configuré dans .env
        if (oauth != null && oauthHandler != null && oauth.enabled()) {
            http.addFilterBefore(oauthHandler.intentionFilter(), OAuth2AuthorizationRequestRedirectFilter.class);
            http.oauth2Login(o -> o
                    .loginPage("/login.html")
                    .clientRegistrationRepository(oauth.repository())
                    .userInfoEndpoint(u -> u.userService(oauthHandler.userService()))
                    .successHandler(oauthHandler::onSuccess)
                    .failureHandler(oauthHandler::onFailure));
        }

        http.authorizeHttpRequests(a -> a
                        .requestMatchers("/api/auth/csrf", "/api/health", "/api/auth/config").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/check-email", "/api/auth/oauth/pending").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/connexion", "/api/auth/inscription", "/api/recruteurs",
                                "/api/auth/password-reset/request", "/api/auth/password-reset/confirm",
                                "/api/auth/password-reset/confirm-code", "/api/auth/verify-email",
                                "/api/auth/oauth/complete", "/api/auth/oauth/cancel").permitAll()
                        .requestMatchers("/api/**", "/ws/**").access((auth, context) -> {
                            var value = auth.get();
                            return new AuthorizationDecision(value != null && value.getPrincipal() instanceof AccountPrincipal p
                                    && access.allowed(p, context.getRequest()));
                        })
                        // Pages et ressources statiques : publiques, les données passent toutes par l'API.
                        .anyRequest().permitAll())
                .headers(h -> h
                        .contentSecurityPolicy(c -> c.policyDirectives(CONTENT_SECURITY_POLICY))
                        .frameOptions(f -> f.deny())
                        .referrerPolicy(r -> r.policy(ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                "camera=(), microphone=(), geolocation=(), payment=(), usb=()"))
                        .addHeaderWriter(new StaticHeadersWriter("Cross-Origin-Opener-Policy", "same-origin")))
                .csrf(c -> c.ignoringRequestMatchers("/ws/**"))
                .requestCache(c -> c.disable())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((request, response, ex) -> json(response, 401, "Connexion requise."))
                        .accessDeniedHandler((request, response, ex) -> json(response, 403, "Accès refusé ou session expirée.")))
                .logout(l -> l.logoutUrl("/api/auth/logout").invalidateHttpSession(true).deleteCookies("JSESSIONID")
                        .logoutSuccessHandler((request, response, auth) -> response.setStatus(204)));
        return http.build();
    }

    private static void json(jakarta.servlet.http.HttpServletResponse response, int status, String message) throws java.io.IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"message\":\"" + message + "\"}");
    }
}

package com.gi3.matchingcv.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.Set;

/**
 * Cloudflare Turnstile : vérification anti-robot des formulaires publics sensibles
 * (connexion, inscription, mot de passe oublié). Inactive tant que TURNSTILE_SECRET_KEY est vide.
 * Le jeton est envoyé par le navigateur dans l'en-tête X-Turnstile-Token.
 */
@Component
public class TurnstileFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(TurnstileFilter.class);
    private static final Set<String> PROTEGES = Set.of(
            "/api/auth/connexion", "/api/auth/inscription", "/api/recruteurs", "/api/auth/password-reset/request");

    private static final String VERIFIE = "turnstile.verifie";

    private final String secret;
    private final String siteKey;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final ObjectMapper json = new ObjectMapper();

    public TurnstileFilter(@Value("${app.turnstile.secret-key:}") String secret,
                           @Value("${app.turnstile.site-key:}") String siteKey) {
        this.secret = secret == null ? "" : secret.strip();
        this.siteKey = siteKey == null ? "" : siteKey.strip();
    }

    public boolean enabled() {
        return !secret.isEmpty() && !siteKey.isEmpty();
    }

    public String siteKey() {
        return enabled() ? siteKey : null;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !enabled() || !"POST".equals(request.getMethod())
                || !PROTEGES.contains(request.getRequestURI().substring(request.getContextPath().length()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // Une vérification réussie couvre la session 2 minutes (ex. inscription suivie de la connexion automatique).
        var session = request.getSession(false);
        Object ok = session == null ? null : session.getAttribute(VERIFIE);
        if (ok instanceof Long t && System.currentTimeMillis() - t < 120_000) {
            chain.doFilter(request, response);
            return;
        }
        String token = request.getHeader("X-Turnstile-Token");
        if (token == null || token.isBlank() || !verifier(token, request.getRemoteAddr())) {
            response.setStatus(400);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"message\":\"Vérification anti-robot non validée. Cochez la case de vérification puis réessayez.\"}");
            return;
        }
        request.getSession(true).setAttribute(VERIFIE, System.currentTimeMillis());
        chain.doFilter(request, response);
    }

    boolean verifier(String token, String ip) {
        try {
            String form = "secret=" + URLEncoder.encode(secret, StandardCharsets.UTF_8)
                    + "&response=" + URLEncoder.encode(token, StandardCharsets.UTF_8)
                    + "&remoteip=" + URLEncoder.encode(ip == null ? "" : ip, StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://challenges.cloudflare.com/turnstile/v0/siteverify"))
                    .timeout(Duration.ofSeconds(8))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(form)).build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            Map<?, ?> body = json.readValue(res.body(), Map.class);
            return Boolean.TRUE.equals(body.get("success"));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            log.warn("Vérification Turnstile impossible : {}", e.getMessage());
            return false;
        }
    }
}

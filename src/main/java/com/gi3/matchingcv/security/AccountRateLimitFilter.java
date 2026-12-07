package com.gi3.matchingcv.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Limite par adresse IP des formulaires publics sensibles : 20 essais par minute pour la connexion,
 * l'inscription et la récupération de compte, et autant pour la vérification de disponibilité d'un email.
 * Mémoire bornée ; en production, le proxy (Cloudflare) peut ajouter ses propres limites globales.
 * Derrière Cloudflare, l'adresse retenue est celle du visiteur (server.forward-headers-strategy=native).
 */
public class AccountRateLimitFilter extends OncePerRequestFilter {

    static final int ESSAIS_PAR_MINUTE = 20;
    private static final long FENETRE_MS = 60_000;
    private static final int NETTOYAGE_AU_DELA = 10_000;
    private static final int CAPACITE_MAX = 20_000;

    private record Fenetre(long debut, int essais) {}

    private final ConcurrentHashMap<String, Fenetre> fenetres = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean formulaire = request.getMethod().equals("POST") && (path.startsWith("/api/auth/") || path.equals("/api/recruteurs"));
        boolean verificationEmail = request.getMethod().equals("GET") && path.equals("/api/auth/check-email");
        if (!formulaire && !verificationEmail) {
            chain.doFilter(request, response);
            return;
        }

        long now = System.currentTimeMillis();
        if (fenetres.size() > NETTOYAGE_AU_DELA) fenetres.entrySet().removeIf(e -> now - e.getValue().debut() > FENETRE_MS);
        if (fenetres.size() > CAPACITE_MAX) {
            refuser(response);
            return;
        }
        String cle = request.getRemoteAddr() + (verificationEmail ? "#email-check" : "");
        Fenetre f = fenetres.compute(cle, (k, old) -> old == null || now - old.debut() > FENETRE_MS
                ? new Fenetre(now, 1) : new Fenetre(old.debut(), old.essais() + 1));
        if (f.essais() > ESSAIS_PAR_MINUTE) {
            refuser(response);
            return;
        }
        chain.doFilter(request, response);
    }

    private static void refuser(HttpServletResponse response) throws IOException {
        response.setStatus(429);
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"message\":\"Trop de tentatives. Réessayez dans une minute.\"}");
    }
}

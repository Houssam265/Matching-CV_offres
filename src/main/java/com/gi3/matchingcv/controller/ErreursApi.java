package com.gi3.matchingcv.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/**
 * Réponse JSON d'une erreur interceptée dans un contrôleur :
 * le message métier est transmis tel quel ; une erreur technique est journalisée côté serveur
 * et l'utilisateur reçoit un message générique, sans détail interne (SQL, classes, piles d'appel).
 */
final class ErreursApi {

    private static final Logger log = LoggerFactory.getLogger(ErreursApi.class);
    private static final String PAQUET_METIER = "com.gi3.matchingcv.exception";

    private ErreursApi() {}

    static ResponseEntity<Map<String, String>> reponse(Exception e, String contexte) {
        if (e instanceof ResponseStatusException rse)
            return corps(HttpStatus.valueOf(rse.getStatusCode().value()), rse.getReason() != null ? rse.getReason() : contexte);
        if (e instanceof AccessDeniedException)
            return corps(HttpStatus.FORBIDDEN, "Accès refusé.");
        if (e instanceof DataIntegrityViolationException)
            return corps(HttpStatus.CONFLICT, "Cette opération entre en conflit avec des données existantes.");
        if (e instanceof IllegalArgumentException || e instanceof IllegalStateException
                || e.getClass().getPackageName().equals(PAQUET_METIER))
            return corps(HttpStatus.BAD_REQUEST, e.getMessage() != null && !e.getMessage().isBlank() ? e.getMessage() : contexte);
        log.error(contexte, e);
        return corps(HttpStatus.INTERNAL_SERVER_ERROR, contexte + " Réessayez dans un instant.");
    }

    private static ResponseEntity<Map<String, String>> corps(HttpStatus statut, String message) {
        return ResponseEntity.status(statut).body(Map.of("message", message));
    }
}

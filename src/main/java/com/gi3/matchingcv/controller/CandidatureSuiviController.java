package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.service.CandidatureCvService;
import com.gi3.matchingcv.service.SuiviCandidatureService;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Suivi d'une candidature : historique daté et copie du CV envoyé (candidat ou recruteur propriétaire). */
@RestController
public class CandidatureSuiviController {

    private final SuiviCandidatureService suivi;
    private final CandidatureCvService cvs;

    public CandidatureSuiviController(SuiviCandidatureService suivi, CandidatureCvService cvs) {
        this.suivi = suivi;
        this.cvs = cvs;
    }

    /**
     * Historique daté d'une candidature (candidat ou recruteur propriétaire, contrôlé par ResourceAccess).
     * GET /api/candidatures/{id}/historique
     */
    @GetMapping("/api/candidatures/{id}/historique")
    public ResponseEntity<?> historique(@PathVariable Long id) {
        try {
            return ResponseEntity.ok(suivi.historique(id));
        } catch (EntityNotFoundException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    /**
     * Copie du CV envoyé avec la candidature (PDF figé au moment de l'envoi).
     * GET /api/candidatures/{id}/cv-envoye
     */
    @GetMapping("/api/candidatures/{id}/cv-envoye")
    public ResponseEntity<?> cvEnvoye(@PathVariable Long id) {
        return cvs.lire(id).<ResponseEntity<?>>map(cv -> ResponseEntity.ok()
                        .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                        .header(HttpHeaders.CONTENT_DISPOSITION, org.springframework.http.ContentDisposition.inline()
                                .filename(cv.getNomFichier() == null ? "cv.pdf" : cv.getNomFichier().replaceAll("[^A-Za-z0-9._-]", "_")).build().toString())
                        .header(HttpHeaders.CACHE_CONTROL, "no-store")
                        .header("X-Content-Type-Options", "nosniff")
                        .body(cv.getContenu()))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("message", "Aucune copie du CV n'a été conservée pour cette candidature (envoyée avant cette fonctionnalité).")));
    }
}

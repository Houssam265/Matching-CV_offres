package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.AdminGestionService;
import com.gi3.matchingcv.service.EmailNotificationService;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Actions définitives de l'espace administrateur : suppression d'un compte ou d'une offre,
 * envoi d'une annonce. Réservé au rôle ADMIN (chemins /api/admin, voir ResourceAccess).
 */
@RestController
@RequestMapping("/api/admin")
public class AdminGestionController {

    private final AdminGestionService gestion;
    private final EmailNotificationService emails;

    public AdminGestionController(AdminGestionService gestion, EmailNotificationService emails) {
        this.gestion = gestion;
        this.emails = emails;
    }

    @DeleteMapping("/utilisateurs/{id}")
    public Map<String, String> supprimerUtilisateur(@PathVariable Long id) {
        gestion.supprimerUtilisateur(id, Sessions.current().id());
        return Map.of("message", "Compte supprimé : coordonnées anonymisées, documents effacés et sessions fermées.");
    }

    @DeleteMapping("/offres/{id}")
    public Map<String, String> supprimerOffre(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        gestion.supprimerOffre(id, body == null ? null : body.get("motif"), Sessions.current().id());
        return Map.of("message", "Offre supprimée. Le recruteur et les candidats concernés ont été prévenus.");
    }

    public record AnnonceRequest(AdminGestionService.Cible cible, Long utilisateurId, String titre, String message,
                                 String lien, Boolean application, Boolean email) {}

    @PostMapping("/annonces")
    public Map<String, Object> envoyerAnnonce(@RequestBody AnnonceRequest r) {
        var resultat = gestion.envoyerAnnonce(new AdminGestionService.Annonce(r.cible(), r.utilisateurId(), r.titre(), r.message(),
                r.lien(), !Boolean.FALSE.equals(r.application()), Boolean.TRUE.equals(r.email())), Sessions.current().id());
        String message = "Annonce envoyée à " + resultat.destinataires() + " destinataire(s)"
                + (resultat.emails() > 0 ? ", dont " + resultat.emails() + " par email." : ".")
                + (Boolean.TRUE.equals(r.email()) && !resultat.emailDisponible() ? " Le serveur d'emails n'est pas configuré : aucun email n'est parti." : "");
        return Map.of("message", message, "destinataires", resultat.destinataires(), "emails", resultat.emails());
    }

    @GetMapping("/annonces/configuration")
    public Map<String, Boolean> configuration() {
        return Map.of("emailDisponible", emails.disponible());
    }
}

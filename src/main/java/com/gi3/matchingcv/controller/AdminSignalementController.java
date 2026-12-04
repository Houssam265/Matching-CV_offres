package com.gi3.matchingcv.controller;

import com.gi3.matchingcv.model.Signalement;
import com.gi3.matchingcv.model.Utilisateur;
import com.gi3.matchingcv.repository.CandidatureRepository;
import com.gi3.matchingcv.repository.MessageRepository;
import com.gi3.matchingcv.repository.SignalementRepository;
import com.gi3.matchingcv.repository.UtilisateurRepository;
import com.gi3.matchingcv.security.Sessions;
import com.gi3.matchingcv.service.AuditService;
import com.gi3.matchingcv.service.MessagerieService;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Signalements de conversations (espace admin). L'accès est réservé aux administrateurs par ResourceAccess.
 * La conversation signalée est consultable en lecture seule pour décider d'une suite (avertissement, suspension).
 */
@RestController
@RequestMapping("/api/admin/signalements")
@Transactional
public class AdminSignalementController {

    private final SignalementRepository signalements;
    private final UtilisateurRepository utilisateurs;
    private final CandidatureRepository candidatures;
    private final MessageRepository messages;
    private final AuditService audit;

    public AdminSignalementController(SignalementRepository signalements, UtilisateurRepository utilisateurs,
                                      CandidatureRepository candidatures, MessageRepository messages, AuditService audit) {
        this.signalements = signalements;
        this.utilisateurs = utilisateurs;
        this.candidatures = candidatures;
        this.messages = messages;
        this.audit = audit;
    }

    public record Personne(Long id, String nom, String role, boolean actif) {}
    public record SignalementDto(Long id, String motif, String motifLibelle, String details, LocalDateTime dateCreation,
                                 boolean traite, LocalDateTime dateTraitement, Personne auteur, Personne signale,
                                 Long candidatureId, String offreTitre) {}
    public record MessageModerationDto(Long expediteurId, String expediteurNom, boolean deLAuteur, String contenu, LocalDateTime dateEnvoi) {}

    @GetMapping
    @Transactional(readOnly = true)
    public List<SignalementDto> lister() {
        return signalements.findAllByOrderByTraiteAscDateCreationDesc().stream().map(this::versDto).toList();
    }

    @GetMapping("/{id}/messages")
    @Transactional(readOnly = true)
    public List<MessageModerationDto> conversation(@PathVariable Long id) {
        Signalement s = trouver(id);
        return messages.findByCandidatureIdOrderByDateEnvoiAsc(s.getCandidatureId()).stream()
                .map(m -> new MessageModerationDto(m.getExpediteur().getId(), nom(m.getExpediteur()),
                        m.getExpediteur().getId().equals(s.getAuteurId()), m.getContenu(), m.getDateEnvoi()))
                .toList();
    }

    @PatchMapping("/{id}/traiter")
    public SignalementDto traiter(@PathVariable Long id) {
        Signalement s = trouver(id);
        if (!s.isTraite()) {
            s.setTraite(true);
            s.setDateTraitement(LocalDateTime.now());
            signalements.save(s);
            audit.journaliser(Sessions.current().id(), "TRAITER_SIGNALEMENT", "Signalement #" + s.getId(),
                    "Motif : " + MessagerieService.libelleMotif(s.getMotif()));
        }
        return versDto(s);
    }

    @GetMapping("/compteur")
    @Transactional(readOnly = true)
    public Map<String, Long> compteur() {
        return Map.of("enAttente", signalements.countByTraiteFalse());
    }

    private Signalement trouver(Long id) {
        return signalements.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Signalement introuvable."));
    }

    private SignalementDto versDto(Signalement s) {
        String offre = candidatures.findById(s.getCandidatureId()).map(c -> c.getOffre().getTitre()).orElse("Offre supprimée");
        return new SignalementDto(s.getId(), s.getMotif(), MessagerieService.libelleMotif(s.getMotif()), s.getDetails(),
                s.getDateCreation(), s.isTraite(), s.getDateTraitement(), personne(s.getAuteurId()), personne(s.getSignaleId()),
                s.getCandidatureId(), offre);
    }

    private Personne personne(Long id) {
        if (id == null) return null;
        return utilisateurs.findById(id).map(u -> new Personne(u.getId(), nom(u), u.getRole().name(), u.isActive()))
                .orElse(new Personne(id, "Compte supprimé", null, false));
    }

    private static String nom(Utilisateur u) {
        String n = ((u.getPrenom() == null ? "" : u.getPrenom()) + " " + (u.getNom() == null ? "" : u.getNom())).strip();
        return n.isEmpty() ? "Utilisateur" : n;
    }
}

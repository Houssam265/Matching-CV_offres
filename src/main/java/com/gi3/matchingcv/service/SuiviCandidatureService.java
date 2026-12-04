package com.gi3.matchingcv.service;

import com.gi3.matchingcv.model.Candidature;
import com.gi3.matchingcv.model.CandidatureEvenement;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.repository.CandidatureEvenementRepository;
import com.gi3.matchingcv.repository.CandidatureRepository;
import jakarta.persistence.EntityNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Historique daté des candidatures et diffusion temps réel de leurs changements.
 * Les candidatures antérieures à l'historique sont reconstituées à partir de leurs dates.
 */
@Service
@Transactional
public class SuiviCandidatureService {

    public static final String CANDIDAT = "CANDIDAT";
    public static final String RECRUTEUR = "RECRUTEUR";
    public static final String SYSTEME = "SYSTEME";

    public record EvenementDto(StatutCandidature statut, LocalDateTime date, String acteur, String commentaire) {}

    private final CandidatureEvenementRepository evenements;
    private final CandidatureRepository candidatures;
    private final TempsReelService tempsReel;

    public SuiviCandidatureService(CandidatureEvenementRepository evenements, CandidatureRepository candidatures,
                                   TempsReelService tempsReel) {
        this.evenements = evenements;
        this.candidatures = candidatures;
        this.tempsReel = tempsReel;
    }

    /** Enregistre l'étape et prévient les deux participants dont la page est ouverte. */
    public void enregistrer(Candidature c, StatutCandidature statut, String acteur, String commentaire) {
        String texte = commentaire == null || commentaire.isBlank() ? null : commentaire.strip();
        if (texte != null && texte.length() > 500) texte = texte.substring(0, 499) + "…";
        evenements.save(new CandidatureEvenement(c, statut, acteur, texte));
        Long recruteurId = c.getOffre().getRecruteur() != null ? c.getOffre().getRecruteur().getId() : null;
        tempsReel.candidature(c.getId(), c.getOffre().getId(), statut.name(), c.getEtudiant().getId(), recruteurId);
    }

    @Transactional(readOnly = true)
    public List<EvenementDto> historique(Long candidatureId) {
        Candidature c = candidatures.findById(candidatureId)
                .orElseThrow(() -> new EntityNotFoundException("Candidature introuvable : " + candidatureId));
        List<EvenementDto> liste = new ArrayList<>(evenements.findByCandidatureIdOrderByDateEvenementAscIdAsc(candidatureId).stream()
                .map(e -> new EvenementDto(e.getStatut(), e.getDateEvenement(), e.getActeur(), e.getCommentaire()))
                .toList());
        // Candidature créée avant l'historique : l'envoi est reconstitué depuis sa date.
        if (liste.stream().noneMatch(e -> e.statut() == StatutCandidature.ENVOYEE) && c.getDateCandidature() != null) {
            liste.add(0, new EvenementDto(StatutCandidature.ENVOYEE, c.getDateCandidature(), CANDIDAT, null));
        }
        // Statut courant absent de l'historique (changement antérieur) : ajouté à sa date de traitement.
        StatutCandidature courant = c.getStatut();
        if (courant != null && liste.stream().noneMatch(e -> e.statut() == courant)) {
            LocalDateTime date = c.getDateTraitement() != null ? c.getDateTraitement() : c.getDateCandidature();
            String acteur = courant == StatutCandidature.RETIREE ? CANDIDAT : RECRUTEUR;
            liste.add(new EvenementDto(courant, date, acteur, null));
        }
        return liste;
    }
}

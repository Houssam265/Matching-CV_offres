package com.gi3.matchingcv.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.gi3.matchingcv.model.enums.StatutCandidature;
import com.gi3.matchingcv.model.enums.StatutCompetence;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Vue détaillée d'un candidat pour une offre précise :
 * - Profil complet de l'étudiant (compétences avec provenance, projets, expériences).
 * - Explication détaillée du score de matching calculé pour CETTE offre.
 * - Comparaison entre score à la candidature et score actuel recalculé.
 * - Aucune coordonnée (email) : le recruteur contacte le candidat via la messagerie.
 * - Favori, note interne privée et message d'accompagnement.
 * - Aucun mot de passe exposé.
 */
public record CandidatDetailDto(
        Long candidatureId,
        Long etudiantId,
        Long offreId,
        String offreTitre,
        String nom,
        String prenom,
        String filiere,
        String etablissement,
        StatutCandidature statut,
        LocalDateTime dateCandidature,
        Double scoreCandidature,
        Double scoreActuel,
        boolean scoreModifie,
        MatchingDetailDto matchingDetail,
        List<CompetenceProfilDto> competences,
        List<ProjetCandidatDto> projets,
        List<ExperienceCandidatDto> experiences,
        Boolean favori,
        String noteInterne,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String message,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String messageRecruteur,
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String cvEnvoye
) {
    public CandidatDetailDto(Long candidatureId, Long etudiantId, Long offreId, String offreTitre, String nom, String prenom,
                             String filiere, String etablissement, StatutCandidature statut, LocalDateTime dateCandidature,
                             Double scoreCandidature, Double scoreActuel, boolean scoreModifie, MatchingDetailDto matchingDetail,
                             List<CompetenceProfilDto> competences, List<ProjetCandidatDto> projets,
                             List<ExperienceCandidatDto> experiences, Boolean favori, String noteInterne, String message) {
        this(candidatureId, etudiantId, offreId, offreTitre, nom, prenom, filiere, etablissement, statut, dateCandidature,
                scoreCandidature, scoreActuel, scoreModifie, matchingDetail, competences, projets, experiences, favori,
                noteInterne, message, null, null);
    }

    public CandidatDetailDto(
            Long candidatureId, Long etudiantId, Long offreId, String offreTitre,
            String nom, String prenom, String filiere, String etablissement,
            StatutCandidature statut, LocalDateTime dateCandidature,
            Double scoreCandidature, Double scoreActuel, boolean scoreModifie,
            MatchingDetailDto matchingDetail, List<CompetenceProfilDto> competences,
            List<ProjetCandidatDto> projets, List<ExperienceCandidatDto> experiences
    ) {
        this(candidatureId, etudiantId, offreId, offreTitre, nom, prenom, filiere, etablissement,
                statut, dateCandidature, scoreCandidature, scoreActuel, scoreModifie,
                matchingDetail, competences, projets, experiences, false, null, null);
    }

    public record CompetenceProfilDto(
            Long competenceId,
            String nom,
            String categorie,
            StatutCompetence statut,
            String provenance,
            String provenanceLabel
    ) {}

    public record ProjetCandidatDto(
            Long id,
            String titre,
            String description,
            List<String> competences
    ) {}

    public record ExperienceCandidatDto(
            Long id,
            String poste,
            String entreprise,
            LocalDate dateDebut,
            LocalDate dateFin,
            List<String> competences
    ) {}
}

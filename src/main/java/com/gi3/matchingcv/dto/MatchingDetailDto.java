package com.gi3.matchingcv.dto;

import java.util.List;

/**
 * Détail complet du calcul du score de matching entre un étudiant et une offre.
 */
public record MatchingDetailDto(
        Long etudiantId,
        Long offreId,
        String offreTitre,
        String entreprise,
        Double score,
        boolean scoreDisponible,
        String message,
        Double scoreRequises,
        Double scoreAtouts,
        Double partRequisesMax,
        Double partAtoutsMax,
        int nbRequisesValidees,
        int nbAtoutsValides,
        List<CompetenceDetailScoreDto> competences
) {
    /**
     * Vue candidat : les compétences de l'offre encore en attente (ou rejetées) par l'administrateur
     * ne sont pas affichées. Elles ne comptent de toute façon pas dans le score.
     */
    public MatchingDetailDto pourCandidat() {
        if (competences == null) return this;
        return new MatchingDetailDto(etudiantId, offreId, offreTitre, entreprise, score, scoreDisponible, message,
                scoreRequises, scoreAtouts, partRequisesMax, partAtoutsMax, nbRequisesValidees, nbAtoutsValides,
                competences.stream().filter(c -> !"OFFRE_NON_VALIDEE".equals(c.provenance())).toList());
    }
}

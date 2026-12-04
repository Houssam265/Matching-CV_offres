package com.gi3.matchingcv.model;

import com.gi3.matchingcv.model.enums.StatutCandidature;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * Étape datée du suivi d'une candidature (envoi, consultation, présélection, décision, retrait).
 * Le statut courant reste porté par {@link Candidature} ; cette table en garde l'historique.
 */
@Entity
@Table(name = "candidature_evenements", indexes = {
        @Index(name = "idx_cand_evt_candidature", columnList = "candidature_id, dateEvenement")
})
@Getter @Setter @NoArgsConstructor
public class CandidatureEvenement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "candidature_id", nullable = false)
    private Candidature candidature;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StatutCandidature statut;

    @Column(nullable = false)
    private LocalDateTime dateEvenement;

    /** CANDIDAT, RECRUTEUR ou SYSTEME. */
    @Column(nullable = false, length = 12)
    private String acteur;

    @Column(length = 500)
    private String commentaire;

    public CandidatureEvenement(Candidature candidature, StatutCandidature statut, String acteur, String commentaire) {
        this.candidature = candidature;
        this.statut = statut;
        this.acteur = acteur;
        this.commentaire = commentaire;
        this.dateEvenement = LocalDateTime.now();
    }
}

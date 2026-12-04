package com.gi3.matchingcv.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * Copie figée du CV transmis avec une candidature : le recruteur voit exactement
 * le document envoyé, même si le candidat modifie ou supprime son CV ensuite.
 */
@Entity
@Table(name = "candidature_cvs")
@Getter @Setter @NoArgsConstructor
public class CandidatureCv {

    /** Identifiant de la candidature (une copie par candidature). */
    @Id
    private Long candidatureId;

    @Lob
    @Column(length = 5242880, nullable = false)
    private byte[] contenu;

    /** IMPORTE (PDF déposé par le candidat) ou GENERE (CV créé depuis le profil). */
    @Column(nullable = false, length = 10)
    private String source;

    @Column(length = 150)
    private String nomFichier;

    @Column(nullable = false)
    private LocalDateTime dateEnvoi;
}

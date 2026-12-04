package com.gi3.matchingcv.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** Signalement d'une conversation par l'un de ses participants, traité par l'administration. */
@Entity
@Table(name = "signalements")
@Getter @Setter @NoArgsConstructor
public class Signalement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long auteurId;

    /** Compte signalé (l'autre participant de la conversation). */
    private Long signaleId;

    @Column(nullable = false)
    private Long candidatureId;

    /** SPAM, HARCELEMENT, ARNAQUE, INAPPROPRIE ou AUTRE. */
    @Column(nullable = false, length = 20)
    private String motif;

    @Column(length = 1000)
    private String details;

    @Column(nullable = false)
    private LocalDateTime dateCreation;

    private boolean traite;

    private LocalDateTime dateTraitement;
}

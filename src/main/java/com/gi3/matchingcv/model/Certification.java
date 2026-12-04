package com.gi3.matchingcv.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Certification obtenue par un étudiant (organisme, date, justificatif, compétences associées). */
@Entity
@Table(name = "certifications")
@Getter @Setter @NoArgsConstructor
public class Certification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "etudiant_id", nullable = false)
    private Etudiant etudiant;

    @Column(nullable = false, length = 150)
    private String nom;

    @Column(nullable = false, length = 150)
    private String organisme;

    @Column(nullable = false)
    private LocalDate dateObtention;

    private LocalDate dateExpiration;

    @Column(length = 100)
    private String identifiant;

    @Column(length = 500)
    private String urlVerification;

    @JsonIgnore
    @Lob
    @Column(length = 5242880)
    private byte[] justificatif;

    @Column(length = 60)
    private String justificatifType;

    @Column(length = 150)
    private String justificatifNom;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "certification_competence",
            joinColumns = @JoinColumn(name = "certification_id"),
            inverseJoinColumns = @JoinColumn(name = "competence_id")
    )
    private List<Competence> competences = new ArrayList<>();

    /** Une certification expirée ne prouve plus la compétence. */
    public boolean estValide() {
        return dateExpiration == null || !dateExpiration.isBefore(LocalDate.now());
    }
}

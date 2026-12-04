package com.gi3.matchingcv.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.gi3.matchingcv.model.enums.Role;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "utilisateurs")
@Inheritance(strategy = InheritanceType.JOINED)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public abstract class Utilisateur {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String nom;

    private String prenom;

    @Column(nullable = false, unique = true)
    private String email;

    @JsonIgnore
    @Column(nullable = false)
    private String motDePasse;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;

    private LocalDateTime dateInscription;

    /**
     * Indique si le compte est actif. Un compte suspendu (actif=false) ne peut plus
     * se connecter et ses offres sont masquées. Jamais de suppression physique.
     */
    @Column(nullable = false, columnDefinition = "BIT(1) DEFAULT 1")
    private boolean actif = true;

    @JsonIgnore
    private Long securityVersion = 0L;

    @JsonIgnore
    private Boolean active = true;

    private Boolean emailVerified = false;

    /**
     * Faux pour un compte créé avec Google ou GitHub tant que l'utilisateur n'a pas choisi de mot de passe.
     * Null (comptes antérieurs) vaut « défini ».
     */
    @JsonIgnore
    private Boolean motDePasseDefini;

    private Boolean notificationsEnabled = true;

    public long getSecurityVersion() {
        return securityVersion == null ? 0L : securityVersion;
    }

    public boolean isActive() {
        return actif && !Boolean.FALSE.equals(active);
    }

    public void setActive(Boolean active) {
        this.active = active;
        this.actif = !Boolean.FALSE.equals(active);
    }

    public boolean isActif() {
        return actif && !Boolean.FALSE.equals(active);
    }

    public void setActif(boolean actif) {
        this.actif = actif;
        this.active = actif;
    }

    /** Vrai si l'utilisateur connaît son mot de passe (faux pour un compte Google / GitHub sans mot de passe choisi). */
    public boolean aUnMotDePasse() {
        return !Boolean.FALSE.equals(motDePasseDefini);
    }

    @PrePersist
    public void prePersist() {
        if (dateInscription == null) {
            dateInscription = LocalDateTime.now();
        }
    }
}

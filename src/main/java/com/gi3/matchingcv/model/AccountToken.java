package com.gi3.matchingcv.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Jeton envoyé par email : lien (RESET, VERIFY) ou code à 6 chiffres (CODE).
 * Seule l'empreinte SHA-256 est stockée, jamais le jeton ni le code.
 */
@Entity
@Getter
@Setter
@NoArgsConstructor
public class AccountToken {
    @Id
    @Column(length = 64)
    private String hash;
    private Long userId;
    @Column(length = 16)
    private String purpose;
    private Instant expiresAt;
    /** Codes saisis par erreur (code de vérification uniquement). */
    private Integer tentatives;
}

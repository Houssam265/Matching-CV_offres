package com.gi3.matchingcv.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * Réglages personnels d'un participant sur une conversation : épinglée, en sourdine,
 * archivée ou bloquée. Chaque participant a les siens ; l'autre n'en voit que l'effet du blocage.
 */
@Entity
@Table(name = "conversation_preferences", uniqueConstraints = {
        @UniqueConstraint(name = "uk_conv_pref_user_candidature", columnNames = {"userId", "candidatureId"})
})
@Getter @Setter @NoArgsConstructor
public class ConversationPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    @Column(nullable = false)
    private Long candidatureId;

    private boolean epinglee;
    private boolean sourdine;
    private boolean archivee;
    private boolean bloquee;

    private LocalDateTime dateModification;

    public ConversationPreference(Long userId, Long candidatureId) {
        this.userId = userId;
        this.candidatureId = candidatureId;
    }
}

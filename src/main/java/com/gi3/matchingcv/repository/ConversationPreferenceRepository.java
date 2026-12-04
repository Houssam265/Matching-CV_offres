package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.ConversationPreference;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ConversationPreferenceRepository extends JpaRepository<ConversationPreference, Long> {
    Optional<ConversationPreference> findByUserIdAndCandidatureId(Long userId, Long candidatureId);
    List<ConversationPreference> findByUserId(Long userId);
}

package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.Signalement;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SignalementRepository extends JpaRepository<Signalement, Long> {
    List<Signalement> findAllByOrderByTraiteAscDateCreationDesc();
    long countByTraiteFalse();
}

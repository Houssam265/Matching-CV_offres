package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.CandidatureEvenement;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CandidatureEvenementRepository extends JpaRepository<CandidatureEvenement, Long> {
    List<CandidatureEvenement> findByCandidatureIdOrderByDateEvenementAscIdAsc(Long candidatureId);
}

package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.CandidatureCv;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CandidatureCvRepository extends JpaRepository<CandidatureCv, Long> {
}

package com.gi3.matchingcv.repository;

import com.gi3.matchingcv.model.Certification;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CertificationRepository extends JpaRepository<Certification, Long> {
    List<Certification> findByEtudiantIdOrderByDateObtentionDesc(Long etudiantId);
}

package com.provision.repository;

import com.provision.entity.ResolutionDecision;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** k1697: решения админа по названиям разбора. */
@Repository
public interface ResolutionDecisionRepository extends JpaRepository<ResolutionDecision, Long> {

    Optional<ResolutionDecision> findByDecisionAndNameNorm(
            ResolutionDecision.Decision decision, String nameNorm);

    List<ResolutionDecision> findByDecision(ResolutionDecision.Decision decision);

    List<ResolutionDecision> findAllByOrderByUpdatedAtDesc();

    void deleteByDecisionAndNameNorm(ResolutionDecision.Decision decision, String nameNorm);

    long countByDecision(ResolutionDecision.Decision decision);
}

package com.provision.repository;

import com.provision.entity.TripAmountOverride;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** k1681: оверрайды количества в закупке похода. */
@Repository
public interface TripAmountOverrideRepository extends JpaRepository<TripAmountOverride, Long> {
    List<TripAmountOverride> findByTripId(Long tripId);

    Optional<TripAmountOverride> findByTripIdAndIngredientId(Long tripId, Long ingredientId);

    void deleteByTripIdAndIngredientId(Long tripId, Long ingredientId);
}

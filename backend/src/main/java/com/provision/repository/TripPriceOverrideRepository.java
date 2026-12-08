package com.provision.repository;

import com.provision.entity.TripPriceOverride;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TripPriceOverrideRepository extends JpaRepository<TripPriceOverride, Long> {
    List<TripPriceOverride> findByTripId(Long tripId);

    /** P1-1: оверрайды по набору походов одним запросом (ингредиент — fetch). */
    @org.springframework.data.jpa.repository.Query(
            "SELECT o FROM TripPriceOverride o JOIN FETCH o.ingredient WHERE o.trip.id IN :tripIds")
    List<TripPriceOverride> findByTripIdInWithIngredient(
            @org.springframework.data.repository.query.Param("tripIds") java.util.Collection<Long> tripIds);
    Optional<TripPriceOverride> findByTripIdAndIngredientId(Long tripId, Long ingredientId);
    void deleteByTripIdAndIngredientId(Long tripId, Long ingredientId);
}

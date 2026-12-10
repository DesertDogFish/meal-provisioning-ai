package com.provision.repository;

import com.provision.entity.TripPriceOverride;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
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

    /**
     * k1644 п.4: фактически введённые пользователем цены по продуктам (все его
     * походы) — основа «средней цены продукта», которая постепенно корректирует
     * базовую. Строка: [0] id глобального продукта ({@code snapshot_of}, а для
     * override на глобальный id — сам id), [1] цена за единицу.
     *
     * <p>Отдаём только продукты из набора и только походы ЭТОГО пользователя:
     * чужие чеки в оценку не попадают.</p>
     */
    @Query("""
            SELECT COALESCE(o.ingredient.snapshotOf, o.ingredient.id), o.actualPrice
              FROM TripPriceOverride o
             WHERE o.trip.user.id = :userId
               AND (o.ingredient.snapshotOf IN :productIds OR o.ingredient.id IN :productIds)
            """)
    List<Object[]> findEnteredPricesForProducts(
            @Param("userId") Long userId,
            @Param("productIds") Collection<Long> productIds);
}

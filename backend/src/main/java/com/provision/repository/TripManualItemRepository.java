package com.provision.repository;

import com.provision.entity.TripManualItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface TripManualItemRepository extends JpaRepository<TripManualItem, Long> {

    /**
     * Позиции похода с захватом дня и продукта (без N+1 на список).
     * k3059 (§7а): порядок перетаскивания (position), а не id; position NULL
     * (старые строки) - в конце, по id. Без этого после reload порядок меню
     * откатывался к порядку вставки.
     */
    @Query("SELECT i FROM TripManualItem i " +
            "LEFT JOIN FETCH i.day " +
            "JOIN FETCH i.ingredient " +
            "WHERE i.trip.id = :tripId ORDER BY i.position ASC NULLS LAST, i.id ASC")
    List<TripManualItem> findByTripIdWithRefs(@Param("tripId") Long tripId);

    /** P1-1: те же позиции по набору походов — один запрос на прогресс списка. */
    @Query("SELECT i FROM TripManualItem i " +
            "LEFT JOIN FETCH i.day " +
            "JOIN FETCH i.ingredient " +
            "WHERE i.trip.id IN :tripIds ORDER BY i.position ASC NULLS LAST, i.id ASC")
    List<TripManualItem> findByTripIdInWithRefs(@Param("tripIds") java.util.Collection<Long> tripIds);

    /** R3 (Fix-3): usedIn-проверка удаления продукта — ручные позиции, ссылающиеся на него. */
    @Query("SELECT i FROM TripManualItem i JOIN FETCH i.trip WHERE i.ingredient.id = :ingredientId")
    List<TripManualItem> findByIngredientId(@Param("ingredientId") Long ingredientId);

    /**
     * k2579: ручные позиции похода удаляются явно и ДО похода: их ingredient_id держит
     * RESTRICT на ingredients, а trips каскадом удаляет и trip_manual_items, и ingredients
     * (позиция может ссылаться на trip-scoped копию продукта — TripManualItemService).
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM TripManualItem i WHERE i.trip.id = :tripId")
    void deleteByTripId(@Param("tripId") Long tripId);
}

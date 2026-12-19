package com.provision.repository;

import com.provision.entity.TripIngredientSubstitution;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TripIngredientSubstitutionRepository extends JpaRepository<TripIngredientSubstitution, Long> {
    List<TripIngredientSubstitution> findByTripId(Long tripId);
    List<TripIngredientSubstitution> findByTripIdAndRecipeId(Long tripId, Long recipeId);
    Optional<TripIngredientSubstitution> findByTripIdAndRecipeIdAndFromIngredientId(
        Long tripId, Long recipeId, Long fromIngredientId);
    @Query("SELECT s FROM TripIngredientSubstitution s " +
           "JOIN FETCH s.fromIngredient " +
           "JOIN FETCH s.toIngredient " +
           "WHERE s.trip.id = :tripId")
    List<TripIngredientSubstitution> findByTripIdWithIngredients(@Param("tripId") Long tripId);
    void deleteByTripIdAndRecipeIdAndFromIngredientId(Long tripId, Long recipeId, Long fromIngredientId);

    /** Правки состава без состава рецептов: {@code recipe.ingredients} здесь не грузим -
     * в агрегации закупки состав приходит батчем из
     * {@code RecipeRepository.findAllWithIngredientsByIds}, а дедупликация сущностей
     * в persistence context отдаёт те же рецепты уже с составом. */
    @Query("SELECT s FROM TripIngredientSubstitution s " +
           "JOIN FETCH s.recipe r " +
           "LEFT JOIN FETCH s.fromIngredient " +
           "LEFT JOIN FETCH s.toIngredient " +
           "WHERE s.trip.id = :tripId")
    List<TripIngredientSubstitution> findAllEditsForTrip(@Param("tripId") Long tripId);

    /** P1-1: те же правки по набору походов — один запрос на прогресс списка. */
    @Query("SELECT s FROM TripIngredientSubstitution s " +
           "JOIN FETCH s.recipe r " +
           "LEFT JOIN FETCH s.fromIngredient " +
           "LEFT JOIN FETCH s.toIngredient " +
           "WHERE s.trip.id IN :tripIds")
    List<TripIngredientSubstitution> findAllEditsForTrips(@Param("tripIds") java.util.Collection<Long> tripIds);

    /** FIX P1: правки состава похода вместе с составом затронутых рецептов —
     * одним запросом (JOIN FETCH), чтобы при open-in-view:false не получать
     * LazyInitializationException/N+1 на recipe.getIngredients() вне транзакции. */
    @Query("SELECT s FROM TripIngredientSubstitution s " +
           "JOIN FETCH s.recipe r " +
           "LEFT JOIN FETCH r.ingredients ri " +
           "LEFT JOIN FETCH ri.ingredient " +
           "LEFT JOIN FETCH s.fromIngredient " +
           "LEFT JOIN FETCH s.toIngredient " +
           "WHERE s.trip.id = :tripId")
    List<TripIngredientSubstitution> findAllEditsForTripWithRecipeIngredients(@Param("tripId") Long tripId);

    Optional<TripIngredientSubstitution> findByTripIdAndRecipeIdAndAddedTrueAndToIngredientId(
        Long tripId, Long recipeId, Long toIngredientId);
}

package com.provision.repository;

import com.provision.entity.MealType;
import com.provision.entity.Recipe;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RecipeRepository extends JpaRepository<Recipe, Long> {

    // V20: каталог — только глобальные рецепты (trip_id IS NULL)
    @Query("SELECT r FROM Recipe r WHERE r.tripId IS NULL ORDER BY r.name")
    List<Recipe> findAllOrderByName();
    
    // FIX (скрытый N+1): ingredient.category — LAZY @ManyToOne; при сериализации DTO
    // каждая категория догружалась отдельным «select ... from product_categories».
    // Догружаем категории одним fetch-join вместе с составом рецепта.
    @Query("SELECT r FROM Recipe r LEFT JOIN FETCH r.recipeCategory " +
           "LEFT JOIN FETCH r.ingredients ri LEFT JOIN FETCH ri.ingredient i " +
           "LEFT JOIN FETCH i.category WHERE r.id = :id")
    Recipe findByIdWithIngredients(@Param("id") Long id);

    /**
     * FIX (скрытый N+1 на Ingredient#...): ingredient.category — LAZY @ManyToOne.
     * Для расчёта закупки категория не читается, поэтому вместо fetch-join категории
     * во ВСЕХ запросах списка (раздувание строк на каждый состав рецепта) — пакетная
     * инициализация прокси категорий ОДНИМ запросом «where id IN (...)» в
     * SummaryService.loadCalculationContext. Сериализующие пути (RecipeService/ProductService)
     * используют методы выше с LEFT JOIN FETCH i.category.
     */
    @Query("SELECT r FROM Recipe r LEFT JOIN FETCH r.recipeCategory " +
           "LEFT JOIN FETCH r.ingredients ri LEFT JOIN FETCH ri.ingredient " +
           "WHERE r.id IN :ids")
    List<Recipe> findAllWithIngredientsByIds(@Param("ids") java.util.Collection<Long> ids);
    
    @Query("SELECT r FROM Recipe r LEFT JOIN FETCH r.recipeCategory " +
           "LEFT JOIN FETCH r.ingredients ri LEFT JOIN FETCH ri.ingredient i " +
           "LEFT JOIN FETCH i.category WHERE r.tripId IS NULL ORDER BY r.name")
    List<Recipe> findAllWithIngredients();
    
    /**
     * ADR 17: число ВСЕХ строк, ссылающихся на ассет (включая trip-снепшоты и
     * soft-deleted — @SQLRestriction здесь НЕ действует). Ассет удаляется только при 0.
     */
    @Query(value = "SELECT count(*) FROM recipes WHERE image_asset_id = :assetId", nativeQuery = true)
    long countReferencesToImageAsset(@Param("assetId") Long assetId);

    // NOTE: мёртвый searchByNameOrIngredient удалён (аудит 29.10.2026): вызовов не было,
    // поиск живёт в findWithFilters. LIKE-параметры экранируются вызывающим кодом
    // (RecipeService -> SearchEscape.like) и матчатся с ESCAPE '\' (подзадача 20/30).

    // NOTE: CAST(:search AS string) типизирует параметр — при search == null PostgreSQL
    // иначе выводит lower(bytea) на не типизированном NULL и падает (500).
    @Query("SELECT r FROM Recipe r LEFT JOIN FETCH r.recipeCategory " +
           "LEFT JOIN FETCH r.ingredients ri LEFT JOIN FETCH ri.ingredient i " +
           "LEFT JOIN FETCH i.category " +
           "WHERE r.tripId IS NULL " +
           "AND (:mealType IS NULL OR r.mealType = :mealType) " +
           "AND (:category IS NULL OR r.category = :category) " +
           "AND (:cookMinutes IS NULL OR r.cookMinutes = :cookMinutes) " +
           // k2926: «только любимые» — персональная отметка текущего пользователя.
           // При favoriteOnly = false условие истинно и подзапрос не влияет на выдачу.
           "AND (:favoriteOnly = false OR r.id IN (" +
           "SELECT f.id.recipeId FROM RecipeFavorite f WHERE f.id.userId = :userId)) " +
           "AND (CAST(:search AS string) IS NULL OR (" +
           "LOWER(r.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!' " +
           "OR LOWER(ri.ingredient.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!'))" +
           " ORDER BY r.name")
    List<Recipe> findWithFilters(
            @Param("mealType") MealType mealType,
            @Param("category") String category,
            @Param("cookMinutes") Integer cookMinutes,
            @Param("search") String search,
            @Param("favoriteOnly") boolean favoriteOnly,
            @Param("userId") Long userId);
    
    /**
     * P2-1 (аудит 2026-12): постраничный каталог рецептов.
     *
     * <p>Почему не {@code Page} по сущности с {@code JOIN FETCH}: Hibernate пагинирует
     * join-fetch коллекцию В ПАМЯТИ (предупреждение HHH000104), то есть вытянул бы весь
     * каталог ради одной страницы. Поэтому страница строится двухшагово: сначала id
     * страницы (этот запрос), затем {@link #findAllWithIngredientsByIds} — состав
     * одним batch-запросом.</p>
     *
     * <p>{@code ORDER BY r.name, r.id} — тот же порядок, что у
     * {@link #findAllWithIngredients}; {@code r.id} — тай-брейк для одинаковых
     * названий, иначе записи «плавают» между страницами.</p>
     */
    @Query(value = "SELECT r.id FROM Recipe r " +
           "WHERE r.tripId IS NULL " +
           "AND (:mealType IS NULL OR r.mealType = :mealType) " +
           "AND (:category IS NULL OR r.category = :category) " +
           "AND (:cookMinutes IS NULL OR r.cookMinutes = :cookMinutes) " +
           "AND (:favoriteOnly = false OR r.id IN (" +
           "SELECT f.id.recipeId FROM RecipeFavorite f WHERE f.id.userId = :userId)) " +
           "AND (CAST(:search AS string) IS NULL OR (" +
           "LOWER(r.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!' " +
           "OR r.id IN (SELECT ri.recipe.id FROM RecipeIngredient ri " +
           "WHERE LOWER(ri.ingredient.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!'))) " +
           "ORDER BY r.name, r.id",
           countQuery = "SELECT COUNT(r) FROM Recipe r " +
           "WHERE r.tripId IS NULL " +
           "AND (:mealType IS NULL OR r.mealType = :mealType) " +
           "AND (:category IS NULL OR r.category = :category) " +
           "AND (:cookMinutes IS NULL OR r.cookMinutes = :cookMinutes) " +
           "AND (:favoriteOnly = false OR r.id IN (" +
           "SELECT f.id.recipeId FROM RecipeFavorite f WHERE f.id.userId = :userId)) " +
           "AND (CAST(:search AS string) IS NULL OR (" +
           "LOWER(r.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!' " +
           "OR r.id IN (SELECT ri.recipe.id FROM RecipeIngredient ri " +
           "WHERE LOWER(ri.ingredient.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) ESCAPE '!')))")
    Page<Long> findCatalogIdPage(
            @Param("mealType") MealType mealType,
            @Param("category") String category,
            @Param("cookMinutes") Integer cookMinutes,
            @Param("search") String search,
            @Param("favoriteOnly") boolean favoriteOnly,
            @Param("userId") Long userId,
            Pageable pageable);

    @Query("SELECT COUNT(DISTINCT r) FROM Recipe r " +
           "WHERE r.tripId IS NULL " +
           "AND (:mealType IS NULL OR r.mealType = :mealType) " +
           "AND (:category IS NULL OR r.category = :category) " +
           "AND (:cookMinutes IS NULL OR r.cookMinutes = :cookMinutes)")
    long countWithFilters(
            @Param("mealType") MealType mealType,
            @Param("category") String category,
            @Param("cookMinutes") Integer cookMinutes);

    // V20: trip-scoped снепшоты рецептов
    java.util.Optional<Recipe> findByTripIdAndSnapshotOf(Long tripId, Long snapshotOf);

    List<Recipe> findByTripId(Long tripId);

    /**
     * k2579: trip-scoped копии рецептов удаляются явно и ДО похода (и после блюд).
     * Их строки recipe_ingredients держат RESTRICT на ingredients, а каскад trips
     * удаляет и recipes, и ingredients в неопределённом порядке.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Recipe r WHERE r.tripId = :tripId")
    void deleteByTripId(@Param("tripId") Long tripId);
}

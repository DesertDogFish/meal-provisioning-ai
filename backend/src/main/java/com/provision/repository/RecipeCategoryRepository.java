package com.provision.repository;

import com.provision.entity.RecipeCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** k698: справочник категорий блюд. */
@Repository
public interface RecipeCategoryRepository extends JpaRepository<RecipeCategory, Long> {

    List<RecipeCategory> findAllByOrderBySortOrderAscNameAsc();

    /**
     * k698: поиск без учёта регистра — вход нормализуется на сервисе, дубль не заводится.
     *
     * <p>k1692: ключ счёта — в БД ({@code lower(trim(name))}): тот же ключ, что у
     * уникального индекса {@code uq_recipe_categories_name_norm (lower(btrim(name)))} и у
     * склейки V59. {@code IgnoreCase} шёл через {@code toLowerCase} локали JVM (в турецкой
     * «I» → «ı») и мимо индекса — поэтому строку нормализует БД, а не Java.</p>
     *
     * <p>JPQL {@code trim()} — стандартная функция, Hibernate переписывает её в SQL
     * {@code btrim()} для PostgreSQL. {@code btrim()} в самом JPQL Hibernate 7 отвергает
     * («Parameter 1 of function 'lower()' has type 'STRING', but argument is of type
     * 'java.lang.Object'»), поэтому здесь только {@code trim}. Значение параметра
     * приходит уже нормализованным ({@code RecipeCategoryService.slugOf}).</p>
     */
    @Query("SELECT c FROM RecipeCategory c WHERE lower(trim(c.name)) = :name")
    Optional<RecipeCategory> findByNormalizedName(@Param("name") String name);

    Optional<RecipeCategory> findBySlug(String slug);

    /** k1692: есть ли категория с таким нормализованным именем (ключ схемы). */
    @Query("SELECT count(c) > 0 FROM RecipeCategory c WHERE lower(trim(c.name)) = :name")
    boolean existsByNormalizedName(@Param("name") String name);

    /** Новые категории ставим в конец справочника (шаг 10, бэкфилл даёт 1..7). */
    @Query("SELECT COALESCE(MAX(c.sortOrder), 0) FROM RecipeCategory c")
    int maxSortOrder();

    /**
     * k1691: число глобальных блюд по категориям ОДНИМ GROUP BY — без N+1.
     * Soft-deleted блюда в счётчик не идут, иначе плитка обещала бы «12 блюд» там,
     * где в каталоге видно 9. Категории без блюд в результате отсутствуют —
     * сервис подставляет 0.
     */
    @Query("SELECT r.recipeCategory.id AS categoryId, COUNT(r.id) AS dishCount FROM Recipe r " +
           "WHERE r.tripId IS NULL AND r.recipeCategory IS NOT NULL " +
           "GROUP BY r.recipeCategory.id")
    List<RecipeCategoryDishCount> countDishesByCategory();

    /** Проекция строки {@link #countDishesByCategory()}: id категории и число блюд. */
    interface RecipeCategoryDishCount {
        Long getCategoryId();

        long getDishCount();
    }
}

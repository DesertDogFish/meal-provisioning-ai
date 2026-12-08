package com.provision.repository;

import com.provision.entity.RecipeCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** k698: справочник категорий блюд. */
@Repository
public interface RecipeCategoryRepository extends JpaRepository<RecipeCategory, Long> {

    List<RecipeCategory> findAllByOrderBySortOrderAscNameAsc();

    /** Поиск без учёта регистра — вход нормализуется на сервисе, дубль не заводится. */
    Optional<RecipeCategory> findByNameIgnoreCase(String name);

    Optional<RecipeCategory> findBySlug(String slug);

    boolean existsByNameIgnoreCase(String name);

    /** Новые категории ставим в конец справочника (шаг 10, бэкфилл даёт 1..7). */
    @Query("SELECT COALESCE(MAX(c.sortOrder), 0) FROM RecipeCategory c")
    int maxSortOrder();
}

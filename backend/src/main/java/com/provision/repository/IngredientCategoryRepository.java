package com.provision.repository;

import com.provision.entity.IngredientCategory;
import com.provision.entity.IngredientCategoryId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/** Связка «продукт ↔ категория» (V43): множественные категории продукта. */
@Repository
public interface IngredientCategoryRepository
        extends JpaRepository<IngredientCategory, IngredientCategoryId> {

    List<IngredientCategory> findByIdIngredientId(Long ingredientId);

    List<IngredientCategory> findByIdIngredientIdIn(Collection<Long> ingredientIds);

    void deleteByIdIngredientId(Long ingredientId);
}

package com.provision.repository;

import com.provision.entity.IngredientMapping;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** Задача recipe-ingredient-resolution, подзадача 3: кэш внешнее имя → продукт. */
@Repository
public interface IngredientMappingRepository extends JpaRepository<IngredientMapping, Long> {

    Optional<IngredientMapping> findBySourceAndNameNorm(
            IngredientMapping.Source source, String nameNorm);

    List<IngredientMapping> findByIngredientId(Long ingredientId);

    long countBySource(IngredientMapping.Source source);
}

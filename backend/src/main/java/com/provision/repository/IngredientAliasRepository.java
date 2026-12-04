package com.provision.repository;

import com.provision.entity.IngredientAlias;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/** Синонимы продуктов для импорта рецептов. */
public interface IngredientAliasRepository extends JpaRepository<IngredientAlias, Long> {

    /** Псевдоним уникален (uniq_ingredient_alias_norm), поэтому Optional корректен. */
    Optional<IngredientAlias> findByAliasNorm(String aliasNorm);
}

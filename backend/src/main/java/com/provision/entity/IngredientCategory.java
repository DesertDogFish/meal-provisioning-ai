package com.provision.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Продукт в категории; {@code primary} — главная категория продукта (она одна на продукт). */
@Entity
@Table(name = "ingredient_categories")
@Getter
@Setter
@NoArgsConstructor
public class IngredientCategory {

    @EmbeddedId
    private IngredientCategoryId id;

    @Column(name = "is_primary", nullable = false)
    private boolean primary;

    public IngredientCategory(IngredientCategoryId id, boolean primary) {
        this.id = id;
        this.primary = primary;
    }
}

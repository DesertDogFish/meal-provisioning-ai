package com.provision.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Множественная категория продукта (product-nomenclature п.3, V43).
 *
 * <p>Одна строка = «продукт входит в категорию». {@code primary} помечает главную
 * категорию: она одна на продукт (частичный уникальный индекс
 * {@code uniq_ingredient_categories_primary}) и нужна для сортировки в закупке.
 * Второстепенные категории (например, «Заморозка» у овощей) не мешают.</p>
 */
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

package com.provision.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.io.Serializable;

/** Составной ключ {@code ingredient_categories}: продукт + категория. */
@Embeddable
@Getter
@EqualsAndHashCode
@NoArgsConstructor
@AllArgsConstructor
public class IngredientCategoryId implements Serializable {

    @Column(name = "ingredient_id")
    private Long ingredientId;

    @Column(name = "category_id")
    private Long categoryId;
}

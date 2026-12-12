package com.provision.entity;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** k2112: дефолты и значения сложности (1..10) и признака походного блюда. */
class RecipeComplexityTest {

    @Test
    void defaultsAreOneAndFalse() {
        Recipe recipe = Recipe.builder().build();

        assertEquals(1, recipe.getComplexity());
        assertEquals(false, recipe.getIsTrip());
    }

    @Test
    void builderKeepsExplicitValues() {
        Recipe recipe = Recipe.builder().complexity(7).isTrip(true).build();

        assertEquals(7, recipe.getComplexity());
        assertEquals(true, recipe.getIsTrip());
    }
}

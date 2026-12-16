package com.provision.dto.trip;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record TripIngredientEditResponse(
    Long id,
    Long recipeId,
    String recipeName,
    Long fromIngredientId,
    String fromIngredientName,
    Long toIngredientId,
    String toIngredientName,
    BigDecimal ratio,
    BigDecimal amountPerServing,
    boolean added,
    boolean removed,
    String comment,
    LocalDateTime createdAt,
    // Единицы from/to нужны фронту для EXTRA/SUBST-позиций в закупке и чеке.
    String fromUnit,
    String toUnit
) {}

package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** Запрос пер-походной правки состава: замена (from+to), добавление (from=null, to+amount), удаление (to=null). */
public record TripIngredientEditRequest(
    @NotNull
    Long recipeId,

    Long fromIngredientId,

    Long toIngredientId,

    @DecimalMin(value = "0.0001")
    BigDecimal ratio,

    @DecimalMin(value = "0")
    BigDecimal amountPerServing,

    @Size(max = 500)
    String comment
) {}

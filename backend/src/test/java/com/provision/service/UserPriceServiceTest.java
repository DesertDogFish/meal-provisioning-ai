package com.provision.service;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.RecipeIngredient;
import com.provision.entity.UnitOfMeasure;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.RecipeIngredientRepository;
import com.provision.repository.TripMealRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12 (A3): логика публичных цен вынесена в сервис из контроллера.
 * Проверяем сортировку ответа и короткие выходы для /relevant-to-trips.
 */
class UserPriceServiceTest {

    private final IngredientPriceRepository priceRepository = mock(IngredientPriceRepository.class);
    private final TripMealRepository tripMealRepository = mock(TripMealRepository.class);
    private final RecipeIngredientRepository recipeIngredientRepository = mock(RecipeIngredientRepository.class);
    private final UserPriceService service =
            new UserPriceService(priceRepository, tripMealRepository, recipeIngredientRepository);

    private static IngredientPrice price(long id, long ingredientId) {
        return IngredientPrice.builder()
                .id(id)
                .ingredient(Ingredient.builder()
                        .id(ingredientId).name("P" + ingredientId).unit(UnitOfMeasure.KG).build())
                .pricePerUnit(new BigDecimal("10.00"))
                .currency("RUB")
                .effectiveFrom(LocalDate.of(2026, 1, 1))
                .createdAt(LocalDateTime.of(2026, 1, 1, 10, 0))
                .build();
    }

    private static RecipeIngredient recipeIngredient(long ingredientId) {
        return RecipeIngredient.builder()
                .ingredient(Ingredient.builder().id(ingredientId).build())
                .amount(BigDecimal.ONE)
                .build();
    }

    @Test
    @DisplayName("getPrices: ответ отсортирован по ingredientId")
    void getPricesSortsById() {
        when(priceRepository.findLatestGlobalPricesAsOf(any()))
                .thenReturn(List.of(price(2, 20), price(1, 10)));

        List<IngredientPriceResponse> result = service.getPrices(null);

        assertThat(result).extracting(IngredientPriceResponse::ingredientId).containsExactly(10L, 20L);
    }

    @Test
    @DisplayName("relevant: нет рецептов в походах → пусто без запроса цен")
    void relevantEmptyWhenNoRecipes() {
        when(tripMealRepository.findRecipeIdsByUserId(7L)).thenReturn(List.of());

        assertThat(service.getPricesRelevantToUserTrips(null, 7L)).isEmpty();
        verify(priceRepository, never()).findLatestPricesAsOfForIngredients(any(), any());
    }

    @Test
    @DisplayName("relevant: ингредиенты рецептов дедуплицируются и уходят в запрос цен")
    void relevantUsesDeduplicatedIngredientIds() {
        when(tripMealRepository.findRecipeIdsByUserId(7L)).thenReturn(List.of(10L));
        when(recipeIngredientRepository.findByRecipeIdIn(any()))
                .thenReturn(List.of(recipeIngredient(3), recipeIngredient(3), recipeIngredient(4)));
        when(priceRepository.findLatestPricesAsOfForIngredients(any(), any()))
                .thenReturn(List.of(price(1, 4), price(2, 3)));

        List<IngredientPriceResponse> result = service.getPricesRelevantToUserTrips(null, 7L);

        assertThat(result).extracting(IngredientPriceResponse::ingredientId).containsExactly(3L, 4L);
        verify(priceRepository).findLatestPricesAsOfForIngredients(any(), org.mockito.ArgumentMatchers.eq(Set.of(3L, 4L)));
    }
}

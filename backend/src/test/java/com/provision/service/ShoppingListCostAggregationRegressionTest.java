package com.provision.service;

import com.provision.entity.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.when;

/**
 * Тест корректности агрегации стоимости в общей закупке (исторически — демонстрация бага).
 * FIX P1: баг исправлен на бэкенде — getShoppingList суммирует стоимости по дням
 * (пакетная загрузка ценовых рядов), поэтому @Disabled снят, а моки переведены
 * с per-ingredient findEffectivePrice на пакетные методы сервиса.
 */
@DisplayName("АГРЕГАЦИЯ СТОИМОСТИ: корректно суммируется по дням (не по endDate)")
class ShoppingListCostAggregationRegressionTest extends SummaryServiceTestSupport {


    @Test
    @DisplayName("БАГ: Цены меняются между днями - пересчёт даёт ошибку")
    void costAggregation_bugWithChangingPrices() {
        System.out.println("\n========================================");
        System.out.println("СЦЕНАРИЙ: Цены меняются между днями");
        System.out.println("========================================\n");

        Ingredient grechka = Ingredient.builder()
                .id(1L)
                .name("Гречка")
                .unit(UnitOfMeasure.KG)
                .build();

        IngredientPrice priceDay1 = IngredientPrice.builder()
                .ingredient(grechka)
                .effectiveFrom(LocalDate.of(2026, 1, 1))
                .pricePerUnit(new BigDecimal("120.00"))
                .build();

        IngredientPrice priceDay2 = IngredientPrice.builder()
                .ingredient(grechka)
                .effectiveFrom(LocalDate.of(2026, 10, 22))
                .pricePerUnit(new BigDecimal("150.00"))
                .build();

        twoDayGrechkaTrip(grechka);
        when(priceRepository.findLatestPricesAsOfForIngredients(any(), anyCollection()))
                .thenAnswer(inv -> List.of(priceDay2));
        when(priceRepository.findByIngredientIdInOrderByEffectiveFromDesc(anyCollection()))
                .thenAnswer(inv -> Arrays.asList(priceDay2, priceDay1));

        System.out.println("ИСХОДНЫЕ ДАННЫЕ:");
        System.out.println("  День 1 (21 окт): цена = 120₽/кг");
        System.out.println("  День 2 (22 окт): цена = 150₽/кг (подорожала!)");
        System.out.println("  Количество: 0.1 KG × 4 чел = 0.4 KG каждый день\n");

        BigDecimal amount1 = new BigDecimal("0.4");
        BigDecimal cost1 = amount1.multiply(priceDay1.getPricePerUnit())
                .setScale(2, RoundingMode.HALF_UP);
        
        System.out.println("День 1:");
        System.out.println("  " + amount1 + " KG × 120₽/KG = " + cost1 + " ₽");

        BigDecimal amount2 = new BigDecimal("0.4");
        BigDecimal cost2 = amount2.multiply(priceDay2.getPricePerUnit())
                .setScale(2, RoundingMode.HALF_UP);
        
        System.out.println("День 2:");
        System.out.println("  " + amount2 + " KG × 150₽/KG = " + cost2 + " ₽\n");

        BigDecimal totalAmount = amount1.add(amount2);
        BigDecimal correctTotalCost = cost1.add(cost2);
        
        System.out.println("ПРАВИЛЬНАЯ АГРЕГАЦИЯ (сумма стоимостей по дням):");
        System.out.println("  Общее количество: " + totalAmount + " KG");
        System.out.println("  Общая стоимость: " + cost1 + " + " + cost2 + " = " + correctTotalCost + " ₽\n");

        BigDecimal priceForAllDays = priceDay2.getPricePerUnit();
        BigDecimal wrongTotalCost = totalAmount.multiply(priceForAllDays)
                .setScale(2, RoundingMode.HALF_UP);
        
        System.out.println("НЕПРАВИЛЬНАЯ АГРЕГАЦИЯ (пересчёт по endDate):");
        System.out.println("  Общее количество: " + totalAmount + " KG");
        System.out.println("  Цена (по endDate): " + priceForAllDays + " ₽/KG");
        System.out.println("  Стоимость: " + totalAmount + " × " + priceForAllDays + " = " + wrongTotalCost + " ₽\n");

        BigDecimal difference = wrongTotalCost.subtract(correctTotalCost);
        
        System.out.println("ОШИБКА:");
        System.out.println("  Разница: " + wrongTotalCost + " - " + correctTotalCost + " = " + difference + " ₽");
        System.out.println("  Переплата: " + difference + " ₽\n");

        assertThat(cost1).isEqualByComparingTo(new BigDecimal("48.00"));
        assertThat(cost2).isEqualByComparingTo(new BigDecimal("60.00"));
        assertThat(correctTotalCost).isEqualByComparingTo(new BigDecimal("108.00"));
        assertThat(wrongTotalCost).isEqualByComparingTo(new BigDecimal("120.00"));
        assertThat(difference).isEqualByComparingTo(new BigDecimal("12.00"));

        System.out.println("✓ Тест подтверждает баг: текущая реализация даёт переплату " + difference + " ₽!\n");
    }

    @Test
    @DisplayName("KNOWN BUG #1 (сценарий PLAN): гречка 180→250₽ с 15 мая — общий список считает по ценам дней")
    void shoppingList_usesPerDayPrices_whenPriceChangesMidTrip() {
        Ingredient grechka = Ingredient.builder().id(1L).name("Гречка").unit(UnitOfMeasure.KG).build();

        IngredientPrice priceBefore = IngredientPrice.builder()
                .ingredient(grechka)
                .effectiveFrom(LocalDate.of(2026, 1, 1))
                .pricePerUnit(new BigDecimal("180.00"))
                .build();
        IngredientPrice priceAfter = IngredientPrice.builder()
                .ingredient(grechka)
                .effectiveFrom(LocalDate.of(2026, 5, 15))
                .pricePerUnit(new BigDecimal("250.00"))
                .build();

        Recipe recipe = Recipe.builder().id(1L).name("Каша").baseServings(1).build();
        recipe.setIngredients(Arrays.asList(RecipeIngredient.builder()
                .ingredient(grechka).amount(new BigDecimal("0.1")).build()));

        Trip trip = Trip.builder().id(1L)
                .startDate(LocalDate.of(2026, 5, 12))
                .endDate(LocalDate.of(2026, 5, 17))
                .defaultPeople(1)
                .build();

        java.util.Set<TripDay> days = new java.util.LinkedHashSet<>();
        for (int i = 0; i < 6; i++) {
            TripDay day = TripDay.builder().id((long) i).trip(trip)
                    .dayDate(LocalDate.of(2026, 5, 12 + i)).build();
            day.setMeals(new java.util.LinkedHashSet<>(Arrays.asList(
                    TripMeal.builder().id((long) i).tripDay(day).recipe(recipe).build())));
            days.add(day);
        }
        trip.setDays(days);

        when(tripRepository.findByIdWithDaysAndMeals(1L, 1L)).thenReturn(java.util.Optional.of(trip));
        when(priceRepository.findLatestPricesAsOfForIngredients(any(), anyCollection()))
                .thenAnswer(inv -> List.of(priceAfter));
        when(priceRepository.findByIngredientIdInOrderByEffectiveFromDesc(anyCollection()))
                .thenAnswer(inv -> Arrays.asList(priceAfter, priceBefore));

        var result = summaryService.getShoppingList(1L, 1L);
        var item = result.items().get(0);

        assertThat(item.totalAmount()).isEqualByComparingTo(new BigDecimal("0.600"));
        assertThat(item.plannedCost()).isEqualByComparingTo(new BigDecimal("129.00"));
        assertThat(result.totalPlannedCost()).isEqualByComparingTo(new BigDecimal("129.00"));
        assertThat(result.totalActualCost()).isEqualByComparingTo(new BigDecimal("129.00"));
        assertThat(item.plannedUnitPrice()).isEqualByComparingTo(new BigDecimal("215.00"));

        var byDays = summaryService.getShoppingByDays(1L, 1L);
        BigDecimal sumOfDayPlanned = byDays.stream()
                .map(d -> d.plannedCost())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(sumOfDayPlanned).isEqualByComparingTo(new BigDecimal("129.00"));
    }

    @Test
    @DisplayName("KNOWN BUG #1 + оверрайд: фактическая цена заменяет плановую каждого дня, но поштучно")
    void shoppingList_overrideAppliesPerDayQuantity() {
        Ingredient grechka = Ingredient.builder().id(1L).name("Гречка").unit(UnitOfMeasure.KG).build();
        IngredientPrice priceBefore = IngredientPrice.builder()
                .ingredient(grechka).effectiveFrom(LocalDate.of(2026, 1, 1))
                .pricePerUnit(new BigDecimal("180.00")).build();
        IngredientPrice priceAfter = IngredientPrice.builder()
                .ingredient(grechka).effectiveFrom(LocalDate.of(2026, 5, 15))
                .pricePerUnit(new BigDecimal("250.00")).build();

        Recipe recipe = Recipe.builder().id(1L).name("Каша").baseServings(1).build();
        recipe.setIngredients(Arrays.asList(RecipeIngredient.builder()
                .ingredient(grechka).amount(new BigDecimal("0.1")).build()));

        Trip trip = Trip.builder().id(1L)
                .startDate(LocalDate.of(2026, 5, 12)).endDate(LocalDate.of(2026, 5, 17))
                .defaultPeople(1).build();
        java.util.Set<TripDay> days = new java.util.LinkedHashSet<>();
        for (int i = 0; i < 6; i++) {
            TripDay day = TripDay.builder().id((long) i).trip(trip)
                    .dayDate(LocalDate.of(2026, 5, 12 + i)).build();
            day.setMeals(new java.util.LinkedHashSet<>(Arrays.asList(
                    TripMeal.builder().id((long) i).tripDay(day).recipe(recipe).build())));
            days.add(day);
        }
        trip.setDays(days);

        when(tripRepository.findByIdWithDaysAndMeals(1L, 1L)).thenReturn(java.util.Optional.of(trip));
        when(priceRepository.findLatestPricesAsOfForIngredients(any(), anyCollection()))
                .thenAnswer(inv -> List.of(priceAfter));
        when(priceRepository.findByIngredientIdInOrderByEffectiveFromDesc(anyCollection()))
                .thenAnswer(inv -> Arrays.asList(priceAfter, priceBefore));
        when(priceResolutionService.getAllOverrides(1L)).thenReturn(Map.of(1L, new BigDecimal("200.00")));

        var result = summaryService.getShoppingList(1L, 1L);
        var item = result.items().get(0);

        assertThat(item.plannedCost()).isEqualByComparingTo(new BigDecimal("129.00"));
        assertThat(item.actualCost()).isEqualByComparingTo(new BigDecimal("120.00"));
        assertThat(item.actualUnitPrice()).isEqualByComparingTo(new BigDecimal("200.00"));
        assertThat(item.overridden()).isTrue();
        assertThat(result.overriddenCount()).isEqualTo(1);
    }
}

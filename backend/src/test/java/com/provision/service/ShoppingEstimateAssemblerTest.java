package com.provision.service;

import com.provision.dto.summary.DayShoppingResponse;
import com.provision.dto.summary.ShoppingItemResponse;
import com.provision.dto.summary.ShoppingListResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.UnitOfMeasure;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * k706: примерная цена закупки (≈) — математика на уровне ассемблера.
 *
 * <p>Три ситуации приёмки: позиция без цены оценивается по средней, позиция с ценой
 * остаётся точной, смешанный список даёт {@code estimated=true} и
 * {@code estimatedTotal = плановая + оценки}; пустая история — оценок нет (0), но
 * сумма всё равно помечена приблизительной.</p>
 */
@DisplayName("k706: оценка закупки по средней цене")
class ShoppingEstimateAssemblerTest {

    private static final LocalDate DAY = LocalDate.of(2026, 6, 1);

    private static Ingredient ingredient(long id, String name) {
        return Ingredient.builder()
                .id(id).name(name).nameNorm(name.toLowerCase())
                .unit(UnitOfMeasure.KG).build();
    }

    private static IngredientPrice price(Ingredient ingredient, String value, LocalDate from) {
        return IngredientPrice.builder()
                .ingredient(ingredient)
                .pricePerUnit(new BigDecimal(value))
                .currency("RUB")
                .effectiveFrom(from)
                .build();
    }

    private static ShoppingAggregation agg(Ingredient ing, String amount) {
        ShoppingAggregation a = new ShoppingAggregation(ing);
        a.addAmount(new BigDecimal(amount));
        return a;
    }

    private static Map<Long, ShoppingItemResponse> byId(List<ShoppingItemResponse> items) {
        Map<Long, ShoppingItemResponse> map = new LinkedHashMap<>();
        items.forEach(i -> map.put(i.ingredientId(), i));
        return map;
    }

    @Test
    @DisplayName("смешанный список: цена из каталога точная, без цены — оценка по средней")
    void mixedListUsesAverageOnlyForUnpriced() {
        Ingredient priced = ingredient(1L, "Гречка");
        Ingredient unpriced = ingredient(2L, "Тушенка");
        Ingredient noHistory = ingredient(3L, "Соль");

        Map<Long, ShoppingAggregation> aggregation = new LinkedHashMap<>();
        aggregation.put(1L, agg(priced, "2"));
        aggregation.put(2L, agg(unpriced, "3"));
        aggregation.put(3L, agg(noHistory, "1"));
        Map<LocalDate, Map<Long, ShoppingAggregation>> perDay = Map.of(DAY, aggregation);

        Map<Long, IngredientPrice> planned = Map.of(1L, price(priced, "100.00", DAY));
        Map<Long, BigDecimal> avg = Map.of(2L, new BigDecimal("50.00"));

        ShoppingListAssembler.OverallResult result = ShoppingListAssembler.assembleOverall(
                aggregation, perDay, Map.of(), planned, Map.of(), avg);
        ShoppingListResponse list = ShoppingListAssembler.assembleShoppingList(
                result.items(), result.totalPlannedCost(), result.totalActualCost(),
                ShoppingListAssembler.calculateDeltaPercent(result.totalPlannedCost(), result.totalActualCost()),
                result.overriddenCount(), result.hasMissingPrices(), result.missingIngredients(),
                result.estimated(), result.estimatedTotal());

        Map<Long, ShoppingItemResponse> items = byId(list.items());

        // 1) каталоговая цена — точная позиция, оценка не применяется
        assertThat(items.get(1L).estimated()).isFalse();
        assertThat(items.get(1L).avgUnitPrice()).isNull();
        assertThat(items.get(1L).plannedCost()).isEqualByComparingTo("200.00");
        assertThat(items.get(1L).hasPlannedPrice()).isTrue();

        // 2) без цены, есть история (средняя 50) — оценка 3 × 50 = 150
        assertThat(items.get(2L).estimated()).isTrue();
        assertThat(items.get(2L).avgUnitPrice()).isEqualByComparingTo("50.00");
        assertThat(items.get(2L).plannedCost()).isNull();
        assertThat(items.get(2L).hasPlannedPrice()).isFalse();

        // 3) без цены и без истории — оценивать нечем, точные поля не трогаем
        assertThat(items.get(3L).estimated()).isFalse();
        assertThat(items.get(3L).avgUnitPrice()).isNull();

        // Плановая сумма прежняя (200), estimatedTotal = 200 + 150, флаг ≈ есть.
        assertThat(list.totalPlannedCost()).isEqualByComparingTo("200");
        assertThat(list.estimatedTotal()).isEqualByComparingTo("350");
        assertThat(list.estimated()).isTrue();
        assertThat(list.hasMissingPrices()).isTrue();
    }

    @Test
    @DisplayName("все позиции с ценой: estimated=false, estimatedTotal = плановой сумме")
    void allPricedIsExact() {
        Ingredient priced = ingredient(1L, "Гречка");
        Map<Long, ShoppingAggregation> aggregation = Map.of(1L, agg(priced, "2"));
        Map<LocalDate, Map<Long, ShoppingAggregation>> perDay = Map.of(DAY, aggregation);

        ShoppingListAssembler.OverallResult result = ShoppingListAssembler.assembleOverall(
                aggregation, perDay, Map.of(), Map.of(1L, price(priced, "100.00", DAY)),
                Map.of(), Map.of());
        ShoppingListResponse list = ShoppingListAssembler.assembleShoppingList(
                result.items(), result.totalPlannedCost(), result.totalActualCost(), BigDecimal.ZERO,
                0, result.hasMissingPrices(), result.missingIngredients(),
                result.estimated(), result.estimatedTotal());

        assertThat(list.items().get(0).estimated()).isFalse();
        assertThat(list.estimated()).isFalse();
        assertThat(list.estimatedTotal()).isEqualByComparingTo(list.totalPlannedCost());
        assertThat(list.estimatedTotal()).isEqualByComparingTo("200");
    }

    @Test
    @DisplayName("пустая история цен: оценок нет, estimatedTotal=0, флаг приблизительности есть")
    void emptyHistoryGivesZeroAndFlag() {
        Ingredient noHistory = ingredient(3L, "Соль");
        Map<Long, ShoppingAggregation> aggregation = Map.of(3L, agg(noHistory, "5"));
        Map<LocalDate, Map<Long, ShoppingAggregation>> perDay = Map.of(DAY, aggregation);

        ShoppingListAssembler.OverallResult result = ShoppingListAssembler.assembleOverall(
                aggregation, perDay, Map.of(), Map.of(), Map.of(), Map.of());
        ShoppingListResponse list = ShoppingListAssembler.assembleShoppingList(
                result.items(), result.totalPlannedCost(), result.totalActualCost(), BigDecimal.ZERO,
                0, result.hasMissingPrices(), result.missingIngredients(),
                result.estimated(), result.estimatedTotal());

        assertThat(list.totalPlannedCost()).isEqualByComparingTo("0");
        assertThat(list.estimatedTotal()).isEqualByComparingTo("0");
        assertThat(list.estimated()).as("сумма всё равно приблизительная").isTrue();
        assertThat(list.items().get(0).estimated()).isFalse();
        assertThat(list.items().get(0).avgUnitPrice()).isNull();
        assertThat(list.hasMissingPrices()).isTrue();
        assertThat(list.missingIngredients()).containsExactly("Соль");
    }

    @Test
    @DisplayName("введённая цена (override) главнее средней: позиция точная, средняя не применяется")
    void overrideWinsOverAverage() {
        Ingredient unpriced = ingredient(2L, "Тушенка");
        Map<Long, ShoppingAggregation> aggregation = Map.of(2L, agg(unpriced, "3"));
        Map<LocalDate, Map<Long, ShoppingAggregation>> perDay = Map.of(DAY, aggregation);

        ShoppingListAssembler.OverallResult result = ShoppingListAssembler.assembleOverall(
                aggregation, perDay, Map.of(2L, new BigDecimal("70.00")),
                Map.of(), Map.of(), Map.of(2L, new BigDecimal("50.00")));
        ShoppingListResponse list = ShoppingListAssembler.assembleShoppingList(
                result.items(), result.totalPlannedCost(), result.totalActualCost(), BigDecimal.ZERO,
                1, result.hasMissingPrices(), result.missingIngredients(),
                result.estimated(), result.estimatedTotal());

        ShoppingItemResponse item = list.items().get(0);
        assertThat(item.estimated()).isFalse();
        assertThat(item.actualUnitPrice()).isEqualByComparingTo("70.00");
        assertThat(item.actualCost()).isEqualByComparingTo("210.00");
        assertThat(list.totalPlannedCost()).isEqualByComparingTo("0");
        assertThat(list.estimatedTotal()).isEqualByComparingTo("0");
        assertThat(list.estimated()).as("введённая цена — сумма точная").isFalse();
        assertThat(list.hasMissingPrices()).isFalse();
    }

    @Test
    @DisplayName("сумма дня: компактный конструктор сохраняет прежние поля, новый принимает оценку")
    void dayTotalsCarryEstimate() {
        // Полный расчёт дня требует графа похода — здесь проверяем контракт DTO:
        // компактный конструктор не ломает прежние вызовы, канонический принимает оценку.
        DayShoppingResponse legacy = new DayShoppingResponse("2026-06-01", List.of(), null, null, true);
        assertThat(legacy.estimated()).isTrue();
        assertThat(legacy.estimatedTotal()).isNull();

        DayShoppingResponse exact = new DayShoppingResponse("2026-06-01", List.of(),
                new BigDecimal("100"), new BigDecimal("0"), false, false, new BigDecimal("100"));
        assertThat(exact.estimated()).isFalse();
        assertThat(exact.estimatedTotal()).isEqualByComparingTo("100");
    }
}

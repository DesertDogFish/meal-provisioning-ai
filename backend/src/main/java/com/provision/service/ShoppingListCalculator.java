package com.provision.service;

import com.provision.dto.summary.DayShoppingResponse;
import com.provision.dto.summary.ShoppingItemResponse;
import com.provision.dto.summary.ShoppingListResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.Recipe;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripIngredientSubstitution;
import com.provision.entity.TripManualItem;
import com.provision.entity.TripMeal;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.TripManualItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Подзадача 12 (план plans/done/2026-10-29-full-audit.md): расчёт закупки похода —
 * общий список + по дням + калории/человеко-приёмы (выделено из SummaryService,
 * логика сохранена дословно). Граф похода и гидратированные составы рецептов
 * передаёт вызывающий (SummaryService.loadCalculationContext — один транзакционный
 * batch-обход); калькулятор лишь дочитывает цены/оверрайды/ручные позиции.
 *
 * <p>Инварианты (Known Bug #1, Фаза 14): план/факт общего списка = Σ по дням
 * qty_day × цена дня; итоги — целые рубли (roundToRub), позиции и цены за ед. — точные.
 */
@Component
public final class ShoppingListCalculator {

    private final IngredientPriceRepository priceRepository;
    private final PriceResolutionService priceResolutionService;
    private final TripIngredientEditService tripIngredientEditService;
    /**
     * k1644 п.4: фактически введённые цены по продуктам (чеки прошлых походов) —
     * основа «средней цены продукта» для оценки позиций без каталожной цены.
     */
    private final com.provision.repository.TripPriceOverrideRepository overrideRepository;

    /**
     * Совместимость с прежними вызовами (unit-тесты калькулятора): без репозитория
     * чеков оценка идёт только по каталожной истории — ровно поведение k706.
     */
    ShoppingListCalculator(IngredientPriceRepository priceRepository,
                           PriceResolutionService priceResolutionService,
                           TripIngredientEditService tripIngredientEditService) {
        this(priceRepository, priceResolutionService, tripIngredientEditService, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    ShoppingListCalculator(IngredientPriceRepository priceRepository,
                           PriceResolutionService priceResolutionService,
                           TripIngredientEditService tripIngredientEditService,
                           com.provision.repository.TripPriceOverrideRepository overrideRepository) {
        this.priceRepository = priceRepository;
        this.priceResolutionService = priceResolutionService;
        this.tripIngredientEditService = tripIngredientEditService;
        this.overrideRepository = overrideRepository;
    }

    /**
     * k706: сколько последних срезов цен усредняем для оценки позиции без цены.
     * Три — компромисс: один срез может быть выбросом (акция/ошибка), а длинная
     * история тянет цену к устаревшей.
     */
    private static final int AVG_PRICE_WINDOW = 3;

    /**
     * P1-1: предзагруженные на весь список походов данные. `null`-поля означают
     * «грузить как обычно» — одиночный расчёт ведёт себя ровно как раньше.
     */
    record BatchCalcData(
            Map<Long, List<IngredientPrice>> pricesByIngredient,
            Map<Long, BigDecimal> overrides,
            List<TripManualItem> manualItems) {}

    SummaryService.ShoppingComputation compute(Trip trip, TripCalculationContext ctx, Long tripId,
                                               TripManualItemRepository manualItemRepository) {
        return compute(trip, ctx, tripId, manualItemRepository, null);
    }

    SummaryService.ShoppingComputation compute(Trip trip, TripCalculationContext ctx, Long tripId,
                                               TripManualItemRepository manualItemRepository,
                                               BatchCalcData batch) {
        ShoppingListValidator.validate(trip, ctx, tripId);
        Map<Long, BigDecimal> overrides = batch != null && batch.overrides() != null
                ? batch.overrides()
                : priceResolutionService.getAllOverrides(tripId);

        Map<Long, ShoppingAggregation> aggregation = new LinkedHashMap<>();
        int totalPersonMeals = 0;
        BigDecimal totalCalories = BigDecimal.ZERO;

        TripIngredientEditService.TripEditBundle edits = ctx.edits();

        Map<LocalDate, Map<Long, ShoppingAggregation>> perDayAggregation = new LinkedHashMap<>();

        for (TripDay day : trip.getDays()) {
            Map<Long, ShoppingAggregation> dayAgg =
                    perDayAggregation.computeIfAbsent(day.getDayDate(), k -> new LinkedHashMap<>());
            for (TripMeal meal : day.getMeals()) {
                int mealPeople = MealPlanCalculator.calculateEffectivePeople(trip, day, meal);
                totalPersonMeals += mealPeople;
                Recipe recipe = meal.getRecipe();
                if (recipe.getCaloriesPerServing() != null) {
                    totalCalories = totalCalories.add(
                            BigDecimal.valueOf(recipe.getCaloriesPerServing())
                                    .multiply(BigDecimal.valueOf(mealPeople)));
                }

                List<TripIngredientEditService.EffectiveLine> lines = tripIngredientEditService.applyEdits(
                        tripId, recipe, recipe.getIngredients(),
                        edits.subsFor(recipe.getId()), edits.addedFor(recipe.getId()));

                for (TripIngredientEditService.EffectiveLine line : lines) {
                    BigDecimal mealAmount = line.absolute()
                            ? ShoppingRounding.scaleAmount(line.amountPerServing())
                            : MealPlanCalculator.calculateAmountForMeal(
                                    line.amountPerServing(),
                                    recipe.getBaseServings(),
                                    mealPeople
                            );

                    ShoppingAggregation agg = dayAgg.computeIfAbsent(line.ingredient().getId(), k ->
                            new ShoppingAggregation(line.ingredient()));
                    agg.addAmount(mealAmount);
                    if (agg.substitutedFromName == null && line.substitutedFromName() != null) {
                        agg.substitutedFromName = line.substitutedFromName();
                    }
                    aggregation.computeIfAbsent(line.ingredient().getId(), k ->
                            new ShoppingAggregation(line.ingredient()));
                }
            }
        }

        List<TripManualItem> manualItems;
        if (batch != null && batch.manualItems() != null) {
            manualItems = batch.manualItems();
        } else if (manualItemRepository != null) {
            manualItems = manualItemRepository.findByTripIdWithRefs(tripId);
        } else {
            manualItems = List.of();
        }
        if (!manualItems.isEmpty()) {
                LocalDate lastDay = trip.getDays().stream()
                        .map(TripDay::getDayDate)
                        .max(LocalDate::compareTo)
                        .orElse(trip.getEndDate());
                for (TripManualItem mi : manualItems) {
                    LocalDate key = mi.getDay() != null ? mi.getDay().getDayDate() : lastDay;
                    Map<Long, ShoppingAggregation> dayAgg =
                            perDayAggregation.computeIfAbsent(key, k -> new LinkedHashMap<>());
                    ShoppingAggregation agg = dayAgg.computeIfAbsent(
                            mi.getIngredient().getId(), k -> new ShoppingAggregation(mi.getIngredient()));
                    agg.addAmount(mi.getAmount());
                    aggregation.computeIfAbsent(
                            mi.getIngredient().getId(), k -> new ShoppingAggregation(mi.getIngredient()));
                }
        }

        Map<Long, IngredientPrice> plannedPricesByIngredient = loadLatestPrices(
                aggregation.keySet(), trip.getEndDate(), batch);

        Set<Long> needHistoryOverall = new HashSet<>();
        for (Map.Entry<Long, IngredientPrice> e : plannedPricesByIngredient.entrySet()) {
            if (e.getValue().getEffectiveFrom().isAfter(trip.getStartDate())) {
                needHistoryOverall.add(e.getKey());
            }
        }
        Map<Long, List<IngredientPrice>> overallPriceSeries = new HashMap<>();
        if (!needHistoryOverall.isEmpty()) {
            for (IngredientPrice p : loadPriceSeries(needHistoryOverall, batch)) {
                overallPriceSeries.computeIfAbsent(p.getIngredient().getId(), k -> new ArrayList<>()).add(p);
            }
        }

        Map<Long, BigDecimal> avgUnitPrices = loadAverageUnitPrices(
                aggregation, overrides, plannedPricesByIngredient, batch, trip);

        ShoppingListAssembler.OverallResult overall = ShoppingListAssembler.assembleOverall(
                aggregation, perDayAggregation, overrides, plannedPricesByIngredient, overallPriceSeries,
                avgUnitPrices);

        BigDecimal deltaPercent = ShoppingListAssembler.calculateDeltaPercent(overall.totalPlannedCost(), overall.totalActualCost());

        ShoppingListResponse shoppingList = ShoppingListAssembler.assembleShoppingList(
                overall.items(), overall.totalPlannedCost(), overall.totalActualCost(), deltaPercent,
                overall.overriddenCount(), overall.hasMissingPrices(), overall.missingIngredients(),
                overall.estimated(), overall.estimatedTotal());

        Set<Long> allIngredientIds = new HashSet<>();
        for (Recipe r : ctx.recipesById().values()) {
            if (r.getIngredients() != null) r.getIngredients().forEach(ri -> allIngredientIds.add(ri.getIngredient().getId()));
        }
        for (Map<Long, TripIngredientSubstitution> subs : edits.substitutionsByRecipeAndFrom().values())
            for (TripIngredientSubstitution sub : subs.values()) if (sub.getToIngredient() != null) allIngredientIds.add(sub.getToIngredient().getId());
        for (List<TripIngredientSubstitution> added : edits.addedByRecipe().values())
            for (TripIngredientSubstitution a : added) if (a.getToIngredient() != null) allIngredientIds.add(a.getToIngredient().getId());

        Map<Long, IngredientPrice> basePrices = loadLatestPrices(allIngredientIds, trip.getEndDate(), batch);
        Map<Long, List<IngredientPrice>> priceSeries = new HashMap<>();
        if (!allIngredientIds.isEmpty()) {
            Set<Long> needHistory = new HashSet<>();
            for (Map.Entry<Long, IngredientPrice> e : basePrices.entrySet())
                if (e.getValue().getEffectiveFrom().isAfter(trip.getStartDate())) needHistory.add(e.getKey());
            if (!needHistory.isEmpty())
                for (IngredientPrice p : loadPriceSeries(needHistory, batch))
                    priceSeries.computeIfAbsent(p.getIngredient().getId(), k -> new ArrayList<>()).add(p);
        }

        List<DayShoppingResponse> byDays = ShoppingListAssembler.assembleByDays(
                trip, ctx, tripIngredientEditService, edits, overrides, basePrices, priceSeries,
                avgUnitPrices);

        return new SummaryService.ShoppingComputation(shoppingList, byDays, totalPersonMeals, totalCalories);
    }

    /**
     * FIX P1 (аудит): пакетная загрузка последней действующей на date цены для каждого
     * ингредиента из набора — один DISTINCT ON запрос вместо N вызовов findEffectivePrice.
     * Возвращает map ingredientId -> IngredientPrice; ингредиенты без цен в мапе отсутствуют.
     */
    private Map<Long, IngredientPrice> loadLatestPrices(Collection<Long> ingredientIds, LocalDate date,
                                                        BatchCalcData batch) {
        if (ingredientIds == null || ingredientIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, IngredientPrice> result = new HashMap<>();
        if (batch != null && batch.pricesByIngredient() != null) {
            for (Long id : ingredientIds) {
                for (IngredientPrice p : batch.pricesByIngredient().getOrDefault(id, List.of())) {
                    if (!p.getEffectiveFrom().isAfter(date)) {
                        result.put(id, p);
                        break;
                    }
                }
            }
            return result;
        }
        for (IngredientPrice p : priceRepository.findLatestPricesAsOfForIngredients(date, ingredientIds)) {
            result.putIfAbsent(p.getIngredient().getId(), p);
        }
        return result;
    }

    /**
     * Средняя цена за единицу для позиций БЕЗ каталоговой цены и БЕЗ введённого
     * факта (override) — они точные. Нет оценки — позиции нет в карте (сумма
     * остаётся неполной, как раньше).
     *
     * <p>Источники оценки (k1644 п.4, приоритет сверху вниз):</p>
     * <ol>
     *   <li>медиана фактически введённых пользователем цен по этому продукту во
     *       всех его походах — «средняя цена продукта» постепенно корректирует
     *       базовую цену;</li>
     *   <li>среднее последних {@value #AVG_PRICE_WINDOW} срезов
     *       {@code ingredient_prices} — прежнее поведение k706.</li>
     * </ol>
     *
     * <p>Округление — до минорной единицы валюты (2 знака), как у цен в API.</p>
     */
    private Map<Long, BigDecimal> loadAverageUnitPrices(Map<Long, ShoppingAggregation> aggregation,
                                                        Map<Long, BigDecimal> overrides,
                                                        Map<Long, IngredientPrice> plannedPrices,
                                                        BatchCalcData batch,
                                                        Trip trip) {
        if (aggregation == null || aggregation.isEmpty()) {
            return Map.of();
        }
        Set<Long> unpriced = new HashSet<>();
        for (Long id : aggregation.keySet()) {
            if (!plannedPrices.containsKey(id) && !overrides.containsKey(id)) {
                unpriced.add(id);
            }
        }
        if (unpriced.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<BigDecimal>> enteredByProduct = loadUserEnteredPrices(unpriced, aggregation, trip);
        Map<Long, List<IngredientPrice>> seriesById = new HashMap<>();
        for (IngredientPrice price : loadPriceSeries(unpriced, batch)) {
            seriesById.computeIfAbsent(price.getIngredient().getId(), k -> new ArrayList<>())
                    .add(price);
        }
        Map<Long, BigDecimal> avgByIngredient = new HashMap<>();
        for (Long id : unpriced) {
            BigDecimal median = PriceAverages.median(enteredByProduct.get(globalProductIdOf(aggregation.get(id))));
            if (median != null) {
                avgByIngredient.put(id, median);
                continue;
            }
            List<IngredientPrice> series = seriesById.get(id);
            if (series == null || series.isEmpty()) {
                continue;
            }
            int window = Math.min(AVG_PRICE_WINDOW, series.size());
            BigDecimal sum = BigDecimal.ZERO;
            for (int i = 0; i < window; i++) {
                sum = sum.add(series.get(i).getPricePerUnit());
            }
            avgByIngredient.put(id, ShoppingRounding.divideMoney(sum, BigDecimal.valueOf(window)));
        }
        return avgByIngredient;
    }

    /**
     * k1644 п.4: медианы фактически введённых цен по продуктам — из чеков
     * пользователя во всех его походах. Ключ — id ГЛОБАЛЬНОГО продукта: чек
     * пишется на trip-scoped копию, поэтому берём {@code snapshot_of}.
     */
    private Map<Long, List<BigDecimal>> loadUserEnteredPrices(Set<Long> unpricedIds,
                                                              Map<Long, ShoppingAggregation> aggregation,
                                                              Trip trip) {
        if (trip == null || trip.getUser() == null || overrideRepository == null) {
            return Map.of();
        }
        Set<Long> productIds = new HashSet<>();
        for (Long id : unpricedIds) {
            Long productId = globalProductIdOf(aggregation.get(id));
            if (productId != null) {
                productIds.add(productId);
            }
        }
        if (productIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<BigDecimal>> out = new HashMap<>();
        for (Object[] row : overrideRepository.findEnteredPricesForProducts(trip.getUser().getId(), productIds)) {
            Number productId = (Number) row[0];
            BigDecimal price = (BigDecimal) row[1];
            if (productId == null || price == null || price.signum() <= 0) {
                continue;
            }
            out.computeIfAbsent(productId.longValue(), k -> new ArrayList<>()).add(price);
        }
        return out;
    }

    /** id глобального продукта для позиции закупки (trip-scoped копия → {@code snapshot_of}). */
    private static Long globalProductIdOf(ShoppingAggregation agg) {
        if (agg == null || agg.ingredient() == null) {
            return null;
        }
        return agg.ingredient().getSnapshotOf() != null
                ? agg.ingredient().getSnapshotOf()
                : agg.ingredient().getId();
    }

    /** Ценовой ряд на набор ингредиентов: из предзагрузки или из БД. */
    private List<IngredientPrice> loadPriceSeries(Collection<Long> ingredientIds, BatchCalcData batch) {
        if (ingredientIds == null || ingredientIds.isEmpty()) return List.of();
        if (batch != null && batch.pricesByIngredient() != null) {
            List<IngredientPrice> out = new ArrayList<>();
            for (Long id : ingredientIds) out.addAll(batch.pricesByIngredient().getOrDefault(id, List.of()));
            return out;
        }
        return priceRepository.findByIngredientIdInOrderByEffectiveFromDesc(ingredientIds);
    }

    /**
     * Эффективная цена на dayDate из кэша (без обращения к БД).
     * basePrice — срез на endDate похода; если он датируется позже dayDate, берём из
     * ценового ряда series (отсортирован DESC) первый элемент с effectiveFrom <= dayDate.
     */
    private Optional<IngredientPrice> effectivePriceFromCache(
            Long ingredientId,
            LocalDate dayDate,
            Map<Long, IngredientPrice> basePrices,
            Map<Long, List<IngredientPrice>> series) {
        IngredientPrice base = basePrices.get(ingredientId);
        if (base == null || !base.getEffectiveFrom().isAfter(dayDate)) {
            return Optional.ofNullable(base);
        }
        List<IngredientPrice> history = series.get(ingredientId);
        if (history != null) {
            for (IngredientPrice p : history) {
                if (!p.getEffectiveFrom().isAfter(dayDate)) {
                    return Optional.of(p);
                }
            }
        }
        return Optional.empty();
    }
}

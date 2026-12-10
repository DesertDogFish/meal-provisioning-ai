package com.provision.service;

import com.provision.dto.trip.MealCompositionDtos.CompositionResponse;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse.Item;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse.Substitution;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse.Totals;
import com.provision.entity.*;
import com.provision.repository.TripIngredientSubstitutionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

/**
 * Сборка ответа состава приёма: правки → эффективные количества → замены → итоги.
 *
 * <p>Вынесено из {@link MealCompositionService} (R8): сервис отвечает за загрузку
 * контекста и диф-коммит, а здесь только вычисление ответа.</p>
 */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CompositionResponseBuilder {

    private final TripIngredientSubstitutionRepository substitutionRepository;
    private final SummaryService summaryService;
    private final TripScopedIdResolver tripScopedIdResolver;
    private final PriceResolutionService priceResolutionService;

    CompositionResponse build(MealContext ctx) {
        List<TripIngredientSubstitution> edits =
                substitutionRepository.findByTripIdAndRecipeId(ctx.trip().getId(), ctx.recipe().getId());

        Map<Long, BigDecimal> scaleRatios = new HashMap<>();
        Map<Long, BigDecimal> extraAmounts = new HashMap<>(); // абсолют на приём
        Set<Long> excluded = new HashSet<>();
        Map<Long, TripIngredientSubstitution> replacements = new LinkedHashMap<>();
        for (TripIngredientSubstitution s : edits) {
            if (s.isAdded() || s.getFromIngredient() == null) {
                if (s.getToIngredient() != null && s.getAmountPerServing() != null) {
                    // §3/V21: amount_per_serving added-строки хранит АБСОЛЮТ на приём.
                    extraAmounts.put(s.getToIngredient().getId(), s.getAmountPerServing());
                }
            } else if (s.isRemoved() || s.getToIngredient() == null) {
                excluded.add(s.getFromIngredient().getId());
            } else if (s.getToIngredient().getId().equals(s.getFromIngredient().getId())) {
                scaleRatios.put(s.getFromIngredient().getId(), CompositionCalculator.nvl(s.getRatio()));
            } else {
                replacements.put(s.getFromIngredient().getId(), s);
            }
        }

        int baseServings = ctx.recipe().getBaseServings() != null && ctx.recipe().getBaseServings() > 0
                ? ctx.recipe().getBaseServings() : 1;

        // Кэш ингредиентов состава/правок — нужен уже при построении строк (EXTRA-позиции).
        Map<Long, Ingredient> ingCache = new HashMap<>();
        for (RecipeIngredient ri : ctx.recipe().getIngredients()) {
            ingCache.put(ri.getIngredient().getId(), ri.getIngredient());
        }
        for (TripIngredientSubstitution s : edits) {
            if (s.getFromIngredient() != null) ingCache.putIfAbsent(s.getFromIngredient().getId(), s.getFromIngredient());
            if (s.getToIngredient() != null) ingCache.putIfAbsent(s.getToIngredient().getId(), s.getToIngredient());
        }

        // 1) эффективные количества до замен: SCALE → people → EXCLUDE → EXTRA
        Map<Long, Item> itemsById = new LinkedHashMap<>();
        Map<Long, BigDecimal> effective = new LinkedHashMap<>();
        for (RecipeIngredient ri : ctx.recipe().getIngredients()) {
            Ingredient ing = ri.getIngredient();
            if (excluded.contains(ing.getId())) {
                itemsById.put(ing.getId(), toItem(ing, ri.getAmount(), null, BigDecimal.ZERO,
                        MealCompositionService.STATE_EXCLUDED, null, null));
                effective.put(ing.getId(), BigDecimal.ZERO);
                continue;
            }
            BigDecimal ratio = scaleRatios.get(ing.getId());
            BigDecimal derived = summaryService.calculateAmountForMeal(
                    ri.getAmount(), baseServings, ctx.people());
            if (ratio != null) {
                derived = derived.multiply(ratio).setScale(3, RoundingMode.HALF_UP);
            }
            itemsById.put(ing.getId(), toItem(ing, ri.getAmount(), derived, derived,
                    ratio != null ? MealCompositionService.STATE_SCALED : MealCompositionService.STATE_RECIPE, ratio, null));
            effective.put(ing.getId(), derived);
        }
        for (Map.Entry<Long, BigDecimal> e : extraAmounts.entrySet()) {
            Ingredient ing = tripScopedIdResolver.resolveIngredient(e.getKey(), ingCache);
            if (ing == null) continue;
            itemsById.put(ing.getId(), toItem(ing, null, null, e.getValue(), MealCompositionService.STATE_EXTRA, null, null));
            effective.put(ing.getId(), e.getValue());
        }

        // 2) substitutions: qty[to] += qty[from] × ratio; qty[from] := 0
        List<Substitution> subDtos = new ArrayList<>();
        for (TripIngredientSubstitution s : replacements.values()) {
            Long fromId = s.getFromIngredient().getId();
            Long toId = s.getToIngredient().getId();
            BigDecimal qtyFrom = effective.getOrDefault(fromId, BigDecimal.ZERO);
            BigDecimal moved = qtyFrom.multiply(CompositionCalculator.nvl(s.getRatio()))
                    .setScale(3, RoundingMode.HALF_UP);
            effective.put(fromId, BigDecimal.ZERO);

            // §3: строка-источник ОБНУЛЯЕТСЯ и в ответе (количество перенесено приёмнику) —
            // иначе totals (ккал/вес/цена) и таблица UI считают заменённый продукт дважды
            // (паритет с mockServer: buildCompositionResponse zeroing, PR #53).
            Item fromItem = itemsById.get(fromId);
            if (fromItem != null) {
                itemsById.put(fromId, new Item(fromItem.ingredientId(), fromItem.name(), fromItem.unit(),
                        fromItem.packSize(), fromItem.pieceWeightG(), fromItem.kcalPer100g(),
                        fromItem.baseAmountPerServing(), fromItem.derivedAmount(), BigDecimal.ZERO,
                        fromItem.state(), fromItem.ratio(), fromItem.substitutedFrom(), fromItem.kcalTotal()));
            }

            Item existingTo = itemsById.get(toId);
            BigDecimal baseTo = existingTo != null && existingTo.effectiveAmount() != null
                    ? existingTo.effectiveAmount() : BigDecimal.ZERO;
            // §3: adjustments исходного from-ингредиента (SCALE/EXTRA) переносятся на to
            // вместе с количеством — state получателя наследует их.
            String newState = existingTo != null ? existingTo.state() : MealCompositionService.STATE_RECIPE;
            BigDecimal newRatio = existingTo != null ? existingTo.ratio() : null;
            if (existingTo == null || MealCompositionService.STATE_RECIPE.equals(newState)) {
                String fromState = effective.containsKey(fromId) && itemsById.containsKey(fromId)
                        ? itemsById.get(fromId).state() : MealCompositionService.STATE_EXTRA;
                if (MealCompositionService.STATE_SCALED.equals(fromState)) {
                    newState = MealCompositionService.STATE_SCALED;
                    newRatio = scaleRatios.get(fromId);
                } else if (MealCompositionService.STATE_EXTRA.equals(fromState)) {
                    newState = MealCompositionService.STATE_EXTRA;
                }
            }
            Ingredient toIng = ingCache.get(toId);
            if (toIng == null) toIng = s.getToIngredient();
            itemsById.put(toId, toItem(toIng,
                    existingTo != null ? existingTo.baseAmountPerServing() : null,
                    existingTo != null ? existingTo.derivedAmount() : null,
                    baseTo.add(moved), newState, newRatio,
                    s.getFromIngredient().getName()));
            subDtos.add(new Substitution(s.getId(), fromId, s.getFromIngredient().getName(),
                    toId, s.getToIngredient().getName(), CompositionCalculator.nvl(s.getRatio())));
        }

        // 3) totals: ккал, вес (г), план-стоимость по ЦЕНЕ ДНЯ приёма
        BigDecimal kcal = BigDecimal.ZERO;
        BigDecimal weightGrams = BigDecimal.ZERO;
        BigDecimal plannedCost = BigDecimal.ZERO;
        LocalDate date = ctx.day().getDayDate();
        for (Item item : itemsById.values()) {
            BigDecimal qty = item.effectiveAmount() == null ? BigDecimal.ZERO : item.effectiveAmount();
            if (qty.signum() <= 0) continue;
            Ingredient ing = tripScopedIdResolver.resolveIngredient(item.ingredientId(), ingCache);
            if (ing != null) {
                if (ing.getKcalPer100g() != null) {
                    kcal = kcal.add(CompositionCalculator.kcalOf(qty, ing.getUnit(),
                            ing.getKcalPer100g(), ing.getPieceWeightG()));
                }
                weightGrams = weightGrams.add(CompositionCalculator.weightOfGrams(
                        qty, ing.getUnit(), ing.getPieceWeightG()));
                BigDecimal cost = CompositionCalculator.costOf(qty, priceResolutionService
                        .getPlannedPrice(ing.getId(), date).orElse(null));
                if (cost != null) {
                    plannedCost = plannedCost.add(cost);
                }
            }
        }

        List<Item> orderedItems = new ArrayList<>();
        for (Item item : itemsById.values()) {
            BigDecimal qty = item.effectiveAmount() == null ? BigDecimal.ZERO : item.effectiveAmount();
            Ingredient ing = tripScopedIdResolver.resolveIngredient(item.ingredientId(), ingCache);
            BigDecimal kcalTotal = ing != null && ing.getKcalPer100g() != null && qty.signum() > 0
                    ? CompositionCalculator.kcalOf(qty, ing.getUnit(), ing.getKcalPer100g(),
                            ing.getPieceWeightG())
                            .setScale(1, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;
            orderedItems.add(withKcal(item, kcalTotal));
        }

        return new CompositionResponse(
                ctx.meal().getId(), ctx.day().getDayDate(), ctx.meal().getMealType(), ctx.people(),
                baseServings, ctx.recipe().getId(),
                // Fix-2 (п.7): глобальный id блюда — snapshotOf снепшота или сам id
                ctx.recipe().getSnapshotOf() != null ? ctx.recipe().getSnapshotOf() : ctx.recipe().getId(),
                ctx.recipe().getName(),
                orderedItems, subDtos,
                new Totals(kcal.setScale(1, RoundingMode.HALF_UP),
                        weightGrams.setScale(1, RoundingMode.HALF_UP),
                        plannedCost.setScale(2, RoundingMode.HALF_UP)),
                ctx.meal().getVersion() == null ? 0L : ctx.meal().getVersion());
    }

    private Item toItem(Ingredient ing, BigDecimal basePerServing, BigDecimal derived,
                        BigDecimal effective, String state, BigDecimal ratio, String substitutedFrom) {
        return new Item(ing.getId(), ing.getName(), ing.getUnit().name(),
                ing.getPackSize(), ing.getPieceWeightG(), ing.getKcalPer100g(),
                basePerServing, derived, effective, state, ratio, substitutedFrom, null);
    }

    private Item withKcal(Item i, BigDecimal kcalTotal) {
        return new Item(i.ingredientId(), i.name(), i.unit(), i.packSize(), i.pieceWeightG(),
                i.kcalPer100g(), i.baseAmountPerServing(), i.derivedAmount(), i.effectiveAmount(),
                i.state(), i.ratio(), i.substitutedFrom(), kcalTotal);
    }

    // ================= математика единиц (эталон ARCHITECTURE/calc.ts) =================

}

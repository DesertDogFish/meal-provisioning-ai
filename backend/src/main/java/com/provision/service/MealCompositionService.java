package com.provision.service;

import com.provision.dto.trip.MealCompositionDtos.CompositionPutRequest;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse.Item;
import com.provision.dto.trip.MealCompositionDtos.CompositionResponse.Substitution;
import com.provision.entity.*;
import com.provision.exception.NotFoundException;
import com.provision.repository.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * FORM-meal-composition-spec §3/§4: состав конкретного приёма пищи.
 *
 * Хранение (поверх существующей схемы V19/V20/V21, без новых таблиц):
 *  - RECIPE  — рецептурная строка без правки; derived = amount/baseServings × people;
 *  - SCALED  — правка количества: TripIngredientSubstitution(from=X, to=X, ratio) —
 *              «замена на себя» хранится как ratio-корректировка; derived × ratio;
 *  - EXTRA   — добавленный руками продукт: TripIngredientSubstitution(added=true,
 *              from=null, to=X, amountPerServing). По спеке §3 EXTRA — АБСОЛЮТ НА ПРИЁМ:
 *              в amount_per_serving хранится абсолют (V21), SummaryService не масштабирует
 *              такие строки людьми/baseServings (EffectiveLine.absolute);
 *  - EXCLUDED— мягкое исключение: TripIngredientSubstitution(to=null, removed=true);
 *  - замена  — TripIngredientSubstitution(from=A, to=B, ratio), A≠B: qty(B)+=qty(A)×ratio,
 *              qty(A):=0; SCALE-правки with-продуктов переносятся на B вместе с количеством.
 *
 * V20-привязка: ВСЕ id входящего PUT (items/substitutions) резолвятся в trip-scope
 * (resolveTripScopedId): строка рецепта → её снепшот; глобальный продукт из справочника →
 * snowshot-копия с замороженной ценой. Благодаря этому правки состава, закупка и цены
 * работают в едином пространстве id похода (иначе SUBST/EXTRA цели висели на глобальном
 * каталоге: цены не заморожены, один продукт двоится в закупке, isolation V20 дырявится).
 *
 * Порядок применения зафиксирован в спеке §3: SCALE → people → EXCLUDE → EXTRA → substitutions.
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Transactional(readOnly = true)
public class MealCompositionService {

    public static final String STATE_RECIPE = "RECIPE";
    public static final String STATE_SCALED = "SCALED";
    public static final String STATE_EXTRA = "EXTRA";
    public static final String STATE_EXCLUDED = "EXCLUDED";

    private final TripRepository tripRepository;
    private final RecipeRepository recipeRepository;
    private final IngredientRepository ingredientRepository;
    private final UserRepository userRepository;
    private final SummaryService summaryService;
    private final TripScopedIdResolver tripScopedIdResolver;
    private final CompositionDiffEngine diffEngine;
    private final CompositionResponseBuilder responseBuilder;
    /** BL-41 (AU-13): нужен для OPTIMISTIC_FORCE_INCREMENT на приёме пищи. */
    private final EntityManager entityManager;

    /** GET /trips/{t}/meals/{m}/composition — сервер считает ВСЁ масштабирование. */
    @Transactional(readOnly = true)
    public CompositionResponse getComposition(Long tripId, Long mealId, Long userId) {
        MealContext ctx = loadContext(tripId, mealId, userId);
        return buildResponse(ctx);
    }

    /**
     * PUT /trips/{t}/meals/{m}/composition — атомарный диф-коммит модалки B:
     * сервер сравнивает желаемое состояние с текущими правками блюда, удаляет/создаёт/
     * обновляет записи в ОДНОЙ транзакции; ответ = новый GET composition.
     * Повтор того же тела идемпотентен (ничего не меняется).
     */
    @Transactional
    public CompositionResponse putComposition(Long tripId, Long mealId,
                                              CompositionPutRequest request, Long userId) {
        validate(request);
        MealContext ctx = loadContext(tripId, mealId, userId);

        // BL-41 (AU-13): оптимистичная блокировка АГРЕГАТА приёма.
        // Правки состава живут в trip_ingredient_substitutions, поэтому простой
        // диф-коммит не трогал ни одной версионированной строки: два параллельных
        // batch-PUT на один приём молча перезаписывали друг друга (последний
        // выигрывал). OPTIMISTIC_FORCE_INCREMENT поднимает version у TripMeal на
        // коммите и проверяет её — вторая конкурентная запись получает
        // OptimisticLockingFailureException → GlobalExceptionHandler отдаёт
        // 409 CONCURRENT_MODIFICATION, а не тихую потерю чужих правок.
        entityManager.lock(ctx.meal(), LockModeType.OPTIMISTIC_FORCE_INCREMENT);

        // Дубли ingredientId → 400 (по сырым id запроса)
        Set<Long> seen = new HashSet<>();
        for (CompositionPutRequest.ItemDto item : request.items()) {
            if (!seen.add(item.ingredientId())) {
                throw new IllegalArgumentException("Duplicate ingredientId in items: " + item.ingredientId());
            }
        }

        // V20-привязка: резолвим ВСЕ входящие id в trip-scope (строка рецепта/её снепшот;
        // глобальный продукт из справочника → снепшот-копия с замороженной ценой).
        Set<Long> wantedIds = new LinkedHashSet<>(seen);
        if (request.substitutions() != null) {
            for (CompositionPutRequest.SubstitutionDto s : request.substitutions()) {
                wantedIds.add(s.fromIngredientId());
                wantedIds.add(s.toIngredientId());
            }
        }
        Map<Long, Long> resolved = new LinkedHashMap<>();
        for (Long id : wantedIds) {
            resolved.put(id, tripScopedIdResolver.resolveTripScopedId(ctx, id));
        }

        // Проверки дублей/самозамен — ПОСЛЕ резолва (два разных глобальных id могут
        // отображаться в один снепшот; SUBST «на себя» после снепшота — та же позиция).
        Set<Long> resolvedSeen = new HashSet<>();
        for (CompositionPutRequest.ItemDto item : request.items()) {
            if (!resolvedSeen.add(resolved.get(item.ingredientId()))) {
                throw new IllegalArgumentException("Duplicate ingredientId in items: " + item.ingredientId());
            }
        }
        Set<Long> subSeen = new HashSet<>();
        if (request.substitutions() != null) {
            for (CompositionPutRequest.SubstitutionDto s : request.substitutions()) {
                Long from = resolved.get(s.fromIngredientId());
                Long to = resolved.get(s.toIngredientId());
                if (from.equals(to)) {
                    throw new IllegalArgumentException("From and to ingredients must be different");
                }
                if (!subSeen.add(from)) {
                    throw new IllegalArgumentException("Duplicate substitution from: " + s.fromIngredientId());
                }
            }
        }

        Map<Long, Ingredient> ingredients = new HashMap<>();
        ingredientRepository.findAllById(resolved.values()).forEach(i -> ingredients.put(i.getId(), i));
        for (Long id : resolved.values()) {
            if (!ingredients.containsKey(id)) {
                throw new NotFoundException("Ingredient not found: " + id);
            }
        }

        User user = userRepository.findById(userId).orElse(null);
        diffEngine.applyDiff(ctx, request, resolved, ingredients, user);

        // B2: изменение состава приёма снимает утверждение меню.
        Trip trip = ctx.trip();
        if (trip.getMenuApprovedAt() != null) {
            trip.setMenuApprovedAt(null);
            tripRepository.save(trip);
        }

        // Ответ = свежий GET (пересобрать контекст после изменений набора правок)
        return buildResponse(loadContext(tripId, mealId, userId));
    }

    // ================= расчёт состава =================

    private MealContext loadContext(Long tripId, Long mealId, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        TripDay foundDay = null;
        TripMeal foundMeal = null;
        for (TripDay d : trip.getDays()) {
            for (TripMeal m : d.getMeals()) {
                if (m.getId().equals(mealId)) {
                    foundDay = d;
                    foundMeal = m;
                }
            }
        }
        if (foundMeal == null) {
            throw new NotFoundException("Meal not found in trip");
        }
        List<Recipe> hydrated = recipeRepository.findAllWithIngredientsByIds(
                List.of(foundMeal.getRecipe().getId()));
        if (hydrated.isEmpty()) {
            throw new NotFoundException("Recipe not found");
        }
        Recipe recipe = hydrated.get(0);
        int people = summaryService.calculateEffectivePeople(trip, foundDay, foundMeal);
        return new MealContext(trip, foundDay, foundMeal, recipe, people);
    }

    private CompositionResponse buildResponse(MealContext ctx) {
        return responseBuilder.build(ctx);
    }

    private void validate(CompositionPutRequest request) {
        if (request.items() == null) {
            throw new IllegalArgumentException("items are required");
        }
        for (CompositionPutRequest.ItemDto item : request.items()) {
            String st = item.state();
            if (st == null) throw new IllegalArgumentException("state is required");
            switch (st) {
                case STATE_RECIPE, STATE_EXCLUDED -> { /* ок */ }
                case STATE_EXTRA -> {
                    if (item.amount() == null || item.amount().signum() <= 0) {
                        throw new IllegalArgumentException("EXTRA requires amount > 0");
                    }
                }
                case STATE_SCALED -> {
                    if (item.ratio() == null || item.ratio().signum() <= 0) {
                        throw new IllegalArgumentException("SCALED requires ratio > 0");
                    }
                }
                default -> throw new IllegalArgumentException("Unknown state: " + st);
            }
        }
        if (request.substitutions() != null) {
            for (CompositionPutRequest.SubstitutionDto s : request.substitutions()) {
                if (s.ratio() != null && s.ratio().signum() <= 0) {
                    throw new IllegalArgumentException("substitution ratio must be > 0");
                }
            }
        }
    }
}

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

import java.math.BigDecimal;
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
    private final TripIngredientSubstitutionRepository substitutionRepository;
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
    /** Старый 서비스-вызов без If-Match (внутренние сценарии/тесты): проверку не делает. */
    @Transactional
    public CompositionResponse putComposition(Long tripId, Long mealId,
                                              CompositionPutRequest request, Long userId) {
        return putComposition(tripId, mealId, request, userId, null);
    }

    /**
     * Step 4: PUT с {@code If-Match}. Проверка версии — ДО diffEngine.applyDiff,
     * поэтому устаревший запрос не меняет ни одной строки.
     */
    @Transactional
    public CompositionResponse putComposition(Long tripId, Long mealId,
                                              CompositionPutRequest request, Long userId,
                                              Long expectedVersion) {
        validate(request);
        MealContext ctx = loadContext(tripId, mealId, userId);
        if (expectedVersion != null) {
            com.provision.util.IfMatchVersion.verify(expectedVersion, ctx.meal().getVersion());
        }

        // BL-41 (AU-13): оптимистичная блокировка АГРЕГАТА приёма.
        // Правки состава живут в trip_ingredient_substitutions, поэтому простой
        // диф-коммит не трогал ни одной версионированной строки: два параллельных
        // batch-PUT на один приём молча перезаписывали друг друга (последний
        // выигрывал). OPTIMISTIC_FORCE_INCREMENT поднимает version у TripMeal на
        // коммите и проверяет её — вторая конкурентная запись получает
        // OptimisticLockingFailureException → GlobalExceptionHandler отдаёт
        // 409 CONCURRENT_MODIFICATION, а не тихую потерю чужих правок.
        // Step 2: инкрементим версию В транзакции, чтобы свежий GET в ответе нёс
        // уже новое значение. Hibernate всё равно делает UPDATE ... WHERE version = old
        // (LockModeType.OPTIMISTIC), поэтому физическая гонка даёт 409 — как и раньше.
        // Повтор того же тела меняет версию (PUT — не «тихая» запись), что и нужно
        // клиенту для If-Match.
        entityManager.lock(ctx.meal(), LockModeType.OPTIMISTIC);
        TripMeal meal = ctx.meal();
        meal.setVersion(meal.getVersion() == null ? 1L : meal.getVersion() + 1);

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
        // k1702: отпечаток состава ДО диффа, чтобы отличить реальную правку от ретрая
        // (реплей синка шлёт то же тело; повтор не должен снимать утверждения).
        List<String> compositionBefore = compositionFingerprint(
                substitutionRepository.findByTripIdAndRecipeId(ctx.trip().getId(), ctx.recipe().getId()));
        diffEngine.applyDiff(ctx, request, resolved, ingredients, user);
        // Сравнивать можно только сброшенное на диск состояние: иначе увидим старое.
        substitutionRepository.flush();

        // B2: изменение состава приёма снимает утверждение меню.
        Trip trip = ctx.trip();
        // k1681: изменение состава влияет и на закупку — снимаем оба утверждения.
        // k1702: только если состав реально изменился.
        boolean compositionChanged = !compositionBefore.equals(compositionFingerprint(
                substitutionRepository.findByTripIdAndRecipeId(trip.getId(), ctx.recipe().getId())));
        if (compositionChanged && (trip.getMenuApprovedAt() != null || trip.getShoppingApprovedAt() != null)) {
            trip.setMenuApprovedAt(null);
            trip.setShoppingApprovedAt(null);
            tripRepository.save(trip);
        }

        // Ответ = свежий GET (пересобрать контекст после изменений набора правок)
        return buildResponse(loadContext(tripId, mealId, userId));
    }

    /**
     * Step 6: PATCH /trips/{t}/meals/{m}/composition — частичные правки по ключам.
     * Операции применяются в одной транзакции; ответ = свежий GET composition.
     * Полный PUT остаётся совместимым и работает как раньше.
     */
    @Transactional
    public CompositionResponse patchComposition(Long tripId, Long mealId,
                                                com.provision.dto.trip.MealCompositionDtos.CompositionPatchRequest request,
                                                Long userId) {
        if (request == null || request.ops() == null || request.ops().isEmpty()) {
            throw new IllegalArgumentException("ops are required");
        }
        if (request.version() == null) {
            throw new IllegalArgumentException("version is required");
        }
        MealContext ctx = loadContext(tripId, mealId, userId);
        com.provision.util.IfMatchVersion.verify(request.version(), ctx.meal().getVersion());

        // Валидация ключей и дублей по СЫРЫМ id (до резолва).
        Set<Long> itemKeys = new HashSet<>();
        Set<Long> subKeys = new HashSet<>();
        Map<Long, Long> subToRaw = new HashMap<>();
        Set<Long> wantedIds = new LinkedHashSet<>();
        for (var op : request.ops()) {
            boolean itemOp = op.fromIngredientId() == null;
            Long key = itemOp ? op.ingredientId() : op.fromIngredientId();
            if (key == null) {
                throw new IllegalArgumentException("ingredientId or fromIngredientId is required");
            }
            Set<Long> keys = itemOp ? itemKeys : subKeys;
            if (!keys.add(key)) {
                throw new IllegalArgumentException("Duplicate op key: " + key);
            }
            wantedIds.add(key);
            if (!itemOp) {
                if (op.toIngredientId() == null && !"delete".equals(op.op())) {
                    throw new IllegalArgumentException("toIngredientId is required for substitution op");
                }
                if (op.toIngredientId() != null) {
                    if (op.fromIngredientId().equals(op.toIngredientId())) {
                        throw new IllegalArgumentException("From and to ingredients must be different");
                    }
                    subToRaw.put(key, op.toIngredientId());
                    wantedIds.add(op.toIngredientId());
                }
            } else if ("add".equals(op.op()) || "update".equals(op.op())) {
                String state = op.state();
                if (state == null) throw new IllegalArgumentException("state is required");
                if (!Set.of(STATE_RECIPE, STATE_SCALED, STATE_EXTRA, STATE_EXCLUDED).contains(state)) {
                    throw new IllegalArgumentException("Unknown state: " + state);
                }
                if (STATE_EXTRA.equals(state) && (op.amount() == null || op.amount().signum() <= 0)) {
                    throw new IllegalArgumentException("EXTRA requires amount > 0");
                }
                if (STATE_SCALED.equals(state) && (op.ratio() == null || op.ratio().signum() <= 0)) {
                    throw new IllegalArgumentException("SCALED requires ratio > 0");
                }
            }
        }

        // V20-привязка: все id резолвятся в trip-scope как в putComposition.
        Map<Long, Long> resolved = new LinkedHashMap<>();
        for (Long id : wantedIds) {
            resolved.put(id, tripScopedIdResolver.resolveTripScopedId(ctx, id));
        }
        // Дубли после резолва (два глобальных id → один снепшот).
        Set<Long> resolvedItemKeys = new HashSet<>();
        for (Long raw : itemKeys) {
            if (!resolvedItemKeys.add(resolved.get(raw))) {
                throw new IllegalArgumentException("Duplicate ingredientId after resolution: " + raw);
            }
        }
        for (Long raw : subKeys) {
            Long toRaw = subToRaw.get(raw);
            if (toRaw != null && resolved.get(raw).equals(resolved.get(toRaw))) {
                throw new IllegalArgumentException("From and to ingredients must be different");
            }
        }
        Map<Long, Ingredient> ingredients = new HashMap<>();
        ingredientRepository.findAllById(resolved.values())
                .forEach(i -> ingredients.put(i.getId(), i));
        for (Long id : resolved.values()) {
            if (!ingredients.containsKey(id)) {
                throw new NotFoundException("Ingredient not found: " + id);
            }
        }

        User user = userRepository.findById(userId).orElse(null);
        List<TripIngredientSubstitution> current =
                substitutionRepository.findByTripIdAndRecipeId(ctx.trip().getId(), ctx.recipe().getId());
        // k1702: отпечаток ДО операций (current — управляемые сущности, они мутируют на месте).
        List<String> compositionBefore = compositionFingerprint(current);
        Map<String, TripIngredientSubstitution> byKey = new HashMap<>();
        for (TripIngredientSubstitution s : current) {
            String type = substitutionType(s);
            Long keyId = itemKey(s);
            if (keyId != null) {
                byKey.put(type + ":" + keyId, s);
            }
        }

        for (var op : request.ops()) {
            boolean itemOp = op.fromIngredientId() == null;
            if (itemOp) {
                applyItemOp(ctx, op, resolved, ingredients, user, byKey);
            } else {
                applySubOp(ctx, op, resolved, ingredients, user, byKey);
            }
        }
        substitutionRepository.flush();

        entityManager.lock(ctx.meal(), LockModeType.OPTIMISTIC);
        TripMeal meal = ctx.meal();
        meal.setVersion(meal.getVersion() == null ? 1L : meal.getVersion() + 1);

        Trip trip = ctx.trip();
        // k1681: изменение состава влияет и на закупку — снимаем оба утверждения.
        // k1702: только если состав реально изменился (PATCH с тем же значением — не правка).
        boolean compositionChanged = !compositionBefore.equals(compositionFingerprint(
                substitutionRepository.findByTripIdAndRecipeId(trip.getId(), ctx.recipe().getId())));
        if (compositionChanged && (trip.getMenuApprovedAt() != null || trip.getShoppingApprovedAt() != null)) {
            trip.setMenuApprovedAt(null);
            trip.setShoppingApprovedAt(null);
            tripRepository.save(trip);
        }
        return buildResponse(loadContext(tripId, mealId, userId));
    }

    private String substitutionType(TripIngredientSubstitution s) {
        if (s.isAdded() || s.getFromIngredient() == null) return STATE_EXTRA;
        if (s.isRemoved() || s.getToIngredient() == null) return STATE_EXCLUDED;
        if (s.getFromIngredient().getId().equals(s.getToIngredient().getId())) return STATE_SCALED;
        return "SUBST";
    }

    private Long itemKey(TripIngredientSubstitution s) {
        if (s.getFromIngredient() != null) {
            Long from = s.getFromIngredient().getId();
            if (s.getToIngredient() == null || !s.getToIngredient().getId().equals(from)) return from;
            return from;
        }
        return s.getToIngredient() != null ? s.getToIngredient().getId() : null;
    }

    /**
     * k1702: отпечаток фактического состава правок приёма (тип, позиция, ratio,
     * количество, added/removed). Порядок строк не важен, scale у BigDecimal
     * нормализуется: «1.50» и «1.5» — одно и то же значение.
     */
    private List<String> compositionFingerprint(List<TripIngredientSubstitution> rows) {
        return rows.stream()
                .map(s -> substitutionType(s) + ":" + itemKey(s) + ":" + plain(s.getRatio())
                        + ":" + plain(s.getAmountPerServing()) + ":" + s.isAdded() + ":" + s.isRemoved())
                .sorted()
                .toList();
    }

    private String plain(BigDecimal value) {
        return value == null ? "null" : value.stripTrailingZeros().toPlainString();
    }

    private void applyItemOp(MealContext ctx,
                             com.provision.dto.trip.MealCompositionDtos.CompositionPatchRequest.Op op,
                             Map<Long, Long> resolved, Map<Long, Ingredient> ingredients, User user,
                             Map<String, TripIngredientSubstitution> byKey) {
        long id = resolved.get(op.ingredientId());
        if ("delete".equals(op.op()) || STATE_RECIPE.equals(op.state())) {
            for (String type : List.of(STATE_SCALED, STATE_EXTRA, STATE_EXCLUDED)) {
                TripIngredientSubstitution s = byKey.remove(type + ":" + id);
                if (s != null) substitutionRepository.delete(s);
            }
            return;
        }
        String type = op.state();
        TripIngredientSubstitution existing = byKey.get(type + ":" + id);
        if (existing == null) {
            TripIngredientSubstitution.TripIngredientSubstitutionBuilder b = TripIngredientSubstitution.builder()
                    .trip(ctx.trip()).recipe(ctx.recipe()).createdBy(user)
                    .comment("PATCH via composition");
            switch (type) {
                case STATE_SCALED -> b.fromIngredient(ingredients.get(id)).toIngredient(ingredients.get(id))
                        .ratio(op.ratio()).added(false).removed(false);
                case STATE_EXTRA -> b.fromIngredient(null).toIngredient(ingredients.get(id))
                        .amountPerServing(op.amount()).ratio(BigDecimal.ONE).added(true).removed(false);
                case STATE_EXCLUDED -> b.fromIngredient(ingredients.get(id)).toIngredient(null)
                        .ratio(BigDecimal.ONE).added(false).removed(true);
                default -> throw new IllegalArgumentException("Unsupported item op state: " + type);
            }
            TripIngredientSubstitution saved = substitutionRepository.save(b.build());
            byKey.put(type + ":" + id, saved);
        } else {
            switch (type) {
                case STATE_SCALED -> existing.setRatio(op.ratio());
                case STATE_EXTRA -> existing.setAmountPerServing(op.amount());
                default -> { /* EXCLUDED — нечего обновлять */ }
            }
            substitutionRepository.save(existing);
        }
        // Взаимоисключающие правки одной позиции.
        for (String other : List.of(STATE_SCALED, STATE_EXTRA, STATE_EXCLUDED)) {
            if (other.equals(type)) continue;
            TripIngredientSubstitution s = byKey.remove(other + ":" + id);
            if (s != null) substitutionRepository.delete(s);
        }
    }

    private void applySubOp(MealContext ctx,
                            com.provision.dto.trip.MealCompositionDtos.CompositionPatchRequest.Op op,
                            Map<Long, Long> resolved, Map<Long, Ingredient> ingredients, User user,
                            Map<String, TripIngredientSubstitution> byKey) {
        long from = resolved.get(op.fromIngredientId());
        String key = "SUBST:" + from;
        TripIngredientSubstitution existing = byKey.get(key);
        if ("delete".equals(op.op())) {
            if (existing != null) {
                substitutionRepository.delete(existing);
                byKey.remove(key);
            }
            return;
        }
        long to = resolved.get(op.toIngredientId());
        if (from == to) {
            throw new IllegalArgumentException("From and to ingredients must be different");
        }
        BigDecimal ratio = op.ratio() == null ? BigDecimal.ONE : op.ratio();
        if (existing != null) {
            existing.setToIngredient(ingredients.get(to));
            existing.setRatio(ratio);
            substitutionRepository.save(existing);
        } else {
            TripIngredientSubstitution saved = substitutionRepository.save(TripIngredientSubstitution.builder()
                    .trip(ctx.trip()).recipe(ctx.recipe())
                    .fromIngredient(ingredients.get(from)).toIngredient(ingredients.get(to))
                    .ratio(ratio).added(false).removed(false).createdBy(user)
                    .comment("PATCH substitution").build());
            byKey.put(key, saved);
        }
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

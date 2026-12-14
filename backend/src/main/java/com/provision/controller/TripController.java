package com.provision.controller;

import com.provision.dto.trip.*;
import com.provision.entity.User;
import com.provision.service.TripService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/trips")
@RequiredArgsConstructor
public class TripController {

    private final TripService tripService;
    private final com.provision.service.RecipeService recipeService;
    private final com.provision.service.MealCompositionService mealCompositionService;
    private final com.provision.service.TripAmountOverrideService tripAmountOverrideService;

    /**
     * Список походов. {@code withProgress=false} — не считать прогресс карточек
     * (P1-1 аудита 2026-12: экономит batch-запросы прогресса); по умолчанию true,
     * чтобы существующий клиент получил прежний ответ.
     */
    @GetMapping
    public List<TripResponse> getUserTrips(
            @RequestParam(name = "withProgress", defaultValue = "true") boolean withProgress,
            @AuthenticationPrincipal User user) {
        return tripService.getUserTrips(user.getId(), withProgress);
    }

    @GetMapping("/{id}")
    public TripResponse getTrip(@PathVariable Long id, @AuthenticationPrincipal User user) {
        return tripService.getTrip(id, user.getId());
    }

    /** V20: trip-scoped копии блюд похода (меню ссылается на них, а не на справочник). */
    @GetMapping("/{id}/recipes")
    public java.util.List<com.provision.dto.recipe.RecipeResponse> getTripRecipes(
            @PathVariable Long id,
            @AuthenticationPrincipal User user
    ) {
        return recipeService.getTripRecipes(id, user.getId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TripResponse createTrip(
            @Valid @RequestBody TripRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.createTrip(request, user.getId());
    }

    @PutMapping("/{id}")
    public TripResponse updateTrip(
            @PathVariable Long id,
            @Valid @RequestBody TripRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.updateTrip(id, request, user.getId());
    }

    /** trip-workflow-redesign п.2: toggle утверждения меню этапа ① (owner-only). */
    @PostMapping("/{id}/menu-approval")
    public TripResponse toggleMenuApproval(@PathVariable Long id, @AuthenticationPrincipal User user) {
        return tripService.toggleMenuApproval(id, user.getId());
    }

    /**
     * B3 (#9): toggle подтверждения закупки этапа ③ (owner-only). Аналог
     * menu-approval; до утверждения меню возвращает 409.
     */
    @PostMapping("/{id}/shopping-approval")
    public TripResponse toggleShoppingApproval(@PathVariable Long id, @AuthenticationPrincipal User user) {
        return tripService.toggleShoppingApproval(id, user.getId());
    }

    /**
     * k1681: «правка количества» в ② — оверрайд рассчитанного количества продукта
     * в закупке. GET — все правки похода, PUT/DELETE — одна позиция (owner-only).
     */
    @GetMapping("/{id}/amount-overrides")
    public List<TripAmountOverrideResponse> getAmountOverrides(
            @PathVariable Long id, @AuthenticationPrincipal User user) {
        return tripAmountOverrideService.getOverrides(id, user.getId());
    }

    @PutMapping("/{id}/amount-overrides/{ingredientId}")
    public TripAmountOverrideResponse setAmountOverride(
            @PathVariable Long id,
            @PathVariable Long ingredientId,
            @Valid @RequestBody TripAmountOverrideRequest request,
            @AuthenticationPrincipal User user) {
        return tripAmountOverrideService.setOverride(id, ingredientId, request, user.getId());
    }

    @DeleteMapping("/{id}/amount-overrides/{ingredientId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearAmountOverride(
            @PathVariable Long id,
            @PathVariable Long ingredientId,
            @AuthenticationPrincipal User user) {
        tripAmountOverrideService.deleteOverride(id, ingredientId, user.getId());
    }

    /** k1679: «общая сумма чека» (₽) — главнее построчных чеков; 204 без тела. */
    @PutMapping("/{id}/checks-grand")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setChecksGrandTotal(
            @PathVariable Long id,
            @Valid @RequestBody ChecksGrandTotalRequest request,
            @AuthenticationPrincipal User user) {
        tripService.setChecksGrandTotal(id, request.amount(), user.getId());
    }

    /** k1679: снять общую сумму чека — снова считаем по позициям; 204. */
    @DeleteMapping("/{id}/checks-grand")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearChecksGrandTotal(@PathVariable Long id, @AuthenticationPrincipal User user) {
        tripService.clearChecksGrandTotal(id, user.getId());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTrip(@PathVariable Long id, @AuthenticationPrincipal User user) {
        tripService.deleteTrip(id, user.getId());
    }

    @PutMapping("/{tripId}/days/{dayId}")
    public TripDayResponse updateDay(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @Valid @RequestBody TripDayUpdateRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.updateDay(tripId, dayId, request, user.getId());
    }

    @PostMapping("/{tripId}/days/{dayId}/meals")
    @ResponseStatus(HttpStatus.CREATED)
    public TripMealResponse addMeal(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @Valid @RequestBody TripMealRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.addMeal(tripId, dayId, request, user.getId());
    }

    /**
     * k1691 (ADR 19): пакетная засылка блюд в приём — один транзакционный запрос
     * вместо N одиночных POST. Тело {@link TripMealsBatchRequest} (1..20 id),
     * ответ — 201 и список созданных блюд в порядке {@code recipeIds}; любая
     * ошибка откатывает пачку целиком. Идемпотентность — общий
     * {@code Idempotency-Key} на пачку ({@code IdempotencyFilter}).
     */
    @PostMapping("/{tripId}/days/{dayId}/meals:batch")
    @ResponseStatus(HttpStatus.CREATED)
    public List<TripMealResponse> addMealsBatch(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @Valid @RequestBody TripMealsBatchRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.addMealsBatch(tripId, dayId, request, user.getId());
    }

    @PutMapping("/{tripId}/days/{dayId}/meals/{mealId}")
    public TripMealResponse updateMeal(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @PathVariable Long mealId,
            @Valid @RequestBody TripMealRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.updateMeal(tripId, dayId, mealId, request, user.getId());
    }

    /**
     * k3059 (§7а): перенос/перестановка блюда без delete+create.
     * Тело {@link MealMoveRequest}: {@code dayId} целевого дня и {@code position}.
     * dayId в пути — исходный день блюда. 404 — чужой/неизвестный поход, день
     * или блюдо; 400 — position &lt; 0; 409 — перенос невозможен из-за связей.
     */
    @PatchMapping("/{tripId}/days/{dayId}/meals/{mealId}")
    public TripMealResponse moveMeal(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @PathVariable Long mealId,
            @Valid @RequestBody MealMoveRequest request,
            @AuthenticationPrincipal User user
    ) {
        return tripService.moveMeal(tripId, dayId, mealId, request, user.getId());
    }

    @DeleteMapping("/{tripId}/days/{dayId}/meals/{mealId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMeal(
            @PathVariable Long tripId,
            @PathVariable Long dayId,
            @PathVariable Long mealId,
            @AuthenticationPrincipal User user
    ) {
        tripService.deleteMeal(tripId, dayId, mealId, user.getId());
    }

    /**
     * FORM-meal-composition-spec §4.2: состав приёма (Модалка B).
     * GET /trips/{tripId}/meals/{mealId}/composition — сервер считает ВСЁ масштабирование.
     */
    @GetMapping("/{tripId}/meals/{mealId}/composition")
    public MealCompositionDtos.CompositionResponse getMealComposition(
            @PathVariable Long tripId,
            @PathVariable Long mealId,
            @AuthenticationPrincipal User user
    ) {
        return mealCompositionService.getComposition(tripId, mealId, user.getId());
    }

    /**
     * PUT того же пути — атомарный batch-диф-коммит; ответ = новый GET composition.
     * Step 4: требуется {@code If-Match} с версией из последнего GET; устаревшая
     * версия → 412 VERSION_CONFLICT, отсутствие/невалид → 400.
     */
    @PutMapping("/{tripId}/meals/{mealId}/composition")
    public MealCompositionDtos.CompositionResponse putMealComposition(
            @PathVariable Long tripId,
            @PathVariable Long mealId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch,
            @Valid @RequestBody MealCompositionDtos.CompositionPutRequest request,
            @AuthenticationPrincipal User user
    ) {
        // Обратная совместимость: без If-Match старый клиент работает как раньше;
        // с заголовком — строгая проверка версии (400 невалид / 412 устаревшая).
        Long expectedVersion = com.provision.util.IfMatchVersion.optional(ifMatch);
        return mealCompositionService.putComposition(tripId, mealId, request, user.getId(), expectedVersion);
    }

    /**
     * Step 6: PATCH того же пути — частичные правки по ключам. Версия берётся из
     * тела запроса ({@code version} из последнего GET); несовпадение → 412.
     */
    @PatchMapping("/{tripId}/meals/{mealId}/composition")
    public MealCompositionDtos.CompositionResponse patchMealComposition(
            @PathVariable Long tripId,
            @PathVariable Long mealId,
            @Valid @RequestBody MealCompositionDtos.CompositionPatchRequest request,
            @AuthenticationPrincipal User user
    ) {
        return mealCompositionService.patchComposition(tripId, mealId, request, user.getId());
    }
}

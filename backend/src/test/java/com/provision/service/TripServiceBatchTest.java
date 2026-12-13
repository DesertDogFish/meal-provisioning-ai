package com.provision.service;

import com.provision.dto.trip.TripMealRequest;
import com.provision.dto.trip.TripMealResponse;
import com.provision.dto.trip.TripMealsBatchRequest;
import com.provision.entity.MealType;
import com.provision.entity.Recipe;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripMeal;
import com.provision.exception.NotFoundException;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripDayRepository;
import com.provision.repository.TripIngredientSubstitutionRepository;
import com.provision.repository.TripManualItemRepository;
import com.provision.repository.TripMealRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.LongStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * k1691 (11.12.2026): пакетная засылка блюд в приём — {@code addMealsBatch} (ADR 19).
 *
 * <p>Контракт, который обязан держаться: всё или ничего (ошибка в любом id не
 * оставляет части пачки), дубли и &gt;20 отклоняются, чужой поход — 404, {@code sortOrder}
 * идёт последовательно от максимума дня, утверждение меню и закупки снимается.
 * Проверки — на моках репозиториев, поэтому сверяем состояние объектов и что
 * запись <b>не</b> началась ({@code never()}).</p>
 */
class TripServiceBatchTest {

    private static final Long TRIP_ID = 1L;
    private static final Long DAY_ID = 5L;
    private static final Long USER_ID = 7L;

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final TripDayRepository tripDayRepository = mock(TripDayRepository.class);
    private final TripMealRepository tripMealRepository = mock(TripMealRepository.class);
    private final RecipeRepository recipeRepository = mock(RecipeRepository.class);
    private final TripCatalogSnapshotService snapshotService = mock(TripCatalogSnapshotService.class);

    private final TripService service = new TripService(
            tripRepository,
            tripDayRepository,
            tripMealRepository,
            mock(TripIngredientSubstitutionRepository.class),
            mock(UserRepository.class),
            recipeRepository,
            mock(TripManualItemRepository.class),
            snapshotService,
            mock(TripProgressService.class));

    private TripDay day;

    @BeforeEach
    void setUp() {
        Trip trip = new Trip();
        trip.setId(TRIP_ID);
        trip.setName("T");
        trip.setStartDate(LocalDate.parse("2026-06-01"));
        trip.setEndDate(LocalDate.parse("2026-06-02"));
        trip.setDefaultPeople(4);

        day = new TripDay();
        day.setId(DAY_ID);
        day.setTrip(trip); // toMealResponse читает trip через день
        day.setDayDate(LocalDate.parse("2026-06-01"));
        day.setMeals(new LinkedHashSet<>());
        trip.setDays(new LinkedHashSet<>(List.of(day)));

        when(tripRepository.findByIdWithDaysAndMeals(TRIP_ID, USER_ID)).thenReturn(Optional.of(trip));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));
        when(tripDayRepository.save(any(TripDay.class))).thenAnswer(i -> i.getArgument(0));
        // k1691 (хвост): пачка пишет КАЖДОЕ блюдо (saveAndFlush) ДО маппинга в DTO —
        // id выдаёт INSERT. Мок эмулирует IDENTITY: id присваивается в точке записи.
        when(tripMealRepository.saveAndFlush(any(TripMeal.class))).thenAnswer(i -> {
            TripMeal saved = i.getArgument(0);
            if (saved.getId() == null) saved.setId(7000L + saved.getSortOrder());
            return saved;
        });
        // Снепшот глобального рецепта — копия «для похода» (tripId проставлен).
        when(snapshotService.snapshotRecipeForTrip(any(Trip.class), any(Recipe.class)))
                .thenAnswer(i -> scopedCopy(i.getArgument(1)));
        when(recipeRepository.findById(any(Long.class)))
                .thenAnswer(i -> Optional.of(globalRecipe(i.getArgument(0))));
    }

    // --- атомарность -------------------------------------------------------

    @Test
    void unknownRecipeInBatchAddsNothing() {
        // 999 — единственный id без рецепта в этом наборе моков.
        when(recipeRepository.findById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L, 999L), USER_ID))
                .isInstanceOf(NotFoundException.class);

        assertThat(day.getMeals())
                .as("ошибка во втором id — первое блюдо тоже не добавлено")
                .isEmpty();
        verify(tripDayRepository, never()).save(any(TripDay.class));
        verify(tripRepository, never()).save(any(Trip.class));
    }

    @Test
    void recipeOfAnotherTripScopeAddsNothing() {
        Recipe foreign = scopedCopy(globalRecipe(102L));
        foreign.setTripId(TRIP_ID + 1);
        when(recipeRepository.findById(102L)).thenReturn(Optional.of(foreign));

        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L, 102L), USER_ID))
                .isInstanceOf(NotFoundException.class);

        assertThat(day.getMeals()).isEmpty();
        verify(tripDayRepository, never()).save(any(TripDay.class));
    }

    @Test
    void foreignTripIsNotFoundAndUntouched() {
        when(tripRepository.findByIdWithDaysAndMeals(TRIP_ID, USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Trip not found");

        verify(recipeRepository, never()).findById(any(Long.class));
        verify(tripDayRepository, never()).save(any(TripDay.class));
    }

    // --- валидация пачки ---------------------------------------------------

    @Test
    void duplicateRecipeIdsRejected() {
        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.BREAKFAST, 101L, 102L, 101L), USER_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Duplicate");

        assertThat(day.getMeals()).isEmpty();
        verify(recipeRepository, never()).findById(any(Long.class));
    }

    @Test
    void exactlyTwentyRecipesAccepted() {
        List<Long> ids = LongStream.rangeClosed(1, TripService.MAX_MEALS_PER_BATCH).boxed().toList();

        List<TripMealResponse> added = service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.DINNER, ids.toArray(new Long[0])), USER_ID);

        assertThat(added)
                .as("ровно 20 — верхняя граница допустима")
                .hasSize(20);
        assertThat(day.getMeals()).hasSize(20);
    }

    @Test
    void moreThanTwentyRecipesRejected() {
        List<Long> ids = LongStream.rangeClosed(1, TripService.MAX_MEALS_PER_BATCH + 1).boxed().toList();

        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.DINNER, ids.toArray(new Long[0])), USER_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("20");

        assertThat(day.getMeals()).isEmpty();
    }

    @Test
    void emptyRecipeIdsRejected() {
        assertThatThrownBy(() -> service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.SNACK), USER_ID))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // --- id в ответе (хвост среза 4, стенд 11.12.2026) --------------------

    @Test
    void batchResponseCarriesIdsOfSavedMeals() {
        List<TripMealResponse> added = service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L, 102L, 103L), USER_ID);

        assertThat(added)
                .as("id блюда выдаёт INSERT: без флаша до маппинга в ответе было id=null")
                .extracting(TripMealResponse::id)
                .doesNotContainNull()
                .doesNotHaveDuplicates()
                .hasSize(3);
        assertThat(added).extracting(TripMealResponse::id)
                .containsExactlyElementsOf(day.getMeals().stream().map(TripMeal::getId).toList());
        assertThat(added).extracting(TripMealResponse::sortOrder).containsExactly(0, 1, 2);
        assertThat(added).extracting(TripMealResponse::recipeName)
                .as("порядок ответа = порядок recipeIds")
                .containsExactly("Recipe 101", "Recipe 102", "Recipe 103");
        verify(tripMealRepository, org.mockito.Mockito.times(3)).saveAndFlush(any(TripMeal.class));
    }

    @Test
    void singleAddMealResponseCarriesIdToo() {
        TripMealResponse meal = service.addMeal(TRIP_ID, DAY_ID,
                new TripMealRequest(MealType.BREAKFAST, 101L, null, 0), USER_ID);

        assertThat(meal.id()).as("одиночный POST и пачка отвечают одинаково: id не null").isNotNull();
    }

    // --- sortOrder ---------------------------------------------------------

    @Test
    void sortOrderContinuesFromDayMaximum() {
        day.getMeals().add(existingMeal(10));

        List<TripMealResponse> added = service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L, 102L, 103L), USER_ID);

        assertThat(added).extracting(TripMealResponse::sortOrder).containsExactly(11, 12, 13);
        // Ответ несёт trip-снепшот (как и POST .../meals): id копии, а не глобального рецепта.
        assertThat(added).extracting(TripMealResponse::recipeId).containsExactly(1101L, 1102L, 1103L);
        assertThat(added).extracting(TripMealResponse::recipeName)
                .containsExactly("Recipe 101", "Recipe 102", "Recipe 103");
        assertThat(day.getMeals()).hasSize(4);
    }

    @Test
    void sortOrderStartsAtZeroForEmptyDay() {
        List<TripMealResponse> added = service.addMealsBatch(TRIP_ID, DAY_ID,
                batch(MealType.LUNCH, 101L, 102L), USER_ID);

        assertThat(added).extracting(TripMealResponse::sortOrder).containsExactly(0, 1);
    }

    @Test
    void peopleOverrideAppliesToWholeBatch() {
        TripMealsBatchRequest request = new TripMealsBatchRequest(MealType.LUNCH, List.of(101L, 102L), 6);

        List<TripMealResponse> added = service.addMealsBatch(TRIP_ID, DAY_ID, request, USER_ID);

        assertThat(added).extracting(TripMealResponse::peopleOverride).containsExactly(6, 6);
    }

    // --- сброс утверждений -------------------------------------------------

    @Test
    void batchRevokesMenuAndShoppingApproval() {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(TRIP_ID, USER_ID).orElseThrow();
        trip.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        trip.setShoppingApprovedAt(LocalDateTime.parse("2026-05-02T10:00:00"));

        service.addMealsBatch(TRIP_ID, DAY_ID, batch(MealType.LUNCH, 101L, 102L), USER_ID);

        assertThat(trip.getMenuApprovedAt()).as("засылка блюд снимает утверждение меню").isNull();
        assertThat(trip.getShoppingApprovedAt()).as("закупка зависит от меню — тоже снимается").isNull();
    }

    // --- addMeal = пачка из одного ----------------------------------------

    @Test
    void singleAddMealGoesThroughBatchOfOne() {
        TripMealResponse meal = service.addMeal(TRIP_ID, DAY_ID,
                new TripMealRequest(MealType.BREAKFAST, 101L, null, 0), USER_ID);

        assertThat(meal.recipeId()).as("ответ — trip-снепшот блюда").isEqualTo(1101L);
        assertThat(meal.sortOrder()).as("sortOrder дня, а не из тела: 0 — пустой день").isZero();
        assertThat(day.getMeals()).hasSize(1);
        verify(tripMealRepository).saveAndFlush(any(TripMeal.class));
    }

    // --- helpers -----------------------------------------------------------

    private static TripMealsBatchRequest batch(MealType mealType, Long... recipeIds) {
        return new TripMealsBatchRequest(mealType, new ArrayList<>(List.of(recipeIds)), null);
    }

    private static Recipe globalRecipe(Long id) {
        Recipe r = new Recipe();
        r.setId(id);
        r.setName("Recipe " + id);
        return r;
    }

    private static Recipe scopedCopy(Recipe global) {
        Recipe copy = new Recipe();
        copy.setId(global.getId() + 1000);
        copy.setName(global.getName());
        copy.setTripId(TRIP_ID);
        return copy;
    }

    private static TripMeal existingMeal(int sortOrder) {
        TripMeal meal = new TripMeal();
        meal.setId(900L + sortOrder);
        meal.setMealType(MealType.BREAKFAST);
        meal.setRecipe(scopedCopy(globalRecipe(500L)));
        meal.setSortOrder(sortOrder);
        return meal;
    }
}

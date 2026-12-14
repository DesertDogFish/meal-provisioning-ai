package com.provision.service;

import com.provision.dto.trip.MealMoveRequest;
import com.provision.dto.trip.TripMealResponse;
import com.provision.entity.MealType;
import com.provision.entity.Recipe;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripMeal;
import com.provision.exception.ConflictException;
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
import org.springframework.dao.DataIntegrityViolationException;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * k3059 (§7а): перенос/перестановка блюда в меню похода.
 *
 * <p>Проверяется эффект: блюдо остаётся той же строкой (id не меняется), день
 * меняется на целевой, позиции дня(ей) становятся плотными 0..n-1, утверждения
 * меню/закупки снимаются. Ошибочные адреса неотличимы от несуществующих (404),
 * а связь, мешающая записи, отдаётся как 409.</p>
 */
class TripServiceMoveTest {

    private static final Long TRIP_ID = 1L;
    private static final Long USER_ID = 7L;
    private static final Long DAY_1 = 5L;
    private static final Long DAY_2 = 6L;

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final TripDayRepository tripDayRepository = mock(TripDayRepository.class);
    private final TripMealRepository tripMealRepository = mock(TripMealRepository.class);
    private final TripIngredientSubstitutionRepository substitutionRepository =
            mock(TripIngredientSubstitutionRepository.class);

    private final TripService service = new TripService(
            tripRepository,
            tripDayRepository,
            tripMealRepository,
            substitutionRepository,
            mock(UserRepository.class),
            mock(RecipeRepository.class),
            mock(TripManualItemRepository.class),
            mock(TripCatalogSnapshotService.class),
            mock(TripProgressService.class));

    private final List<TripMeal> allMeals = new ArrayList<>();
    private Trip trip;
    private TripDay day1;
    private TripDay day2;

    @BeforeEach
    void setUp() {
        trip = new Trip();
        trip.setId(TRIP_ID);
        trip.setName("Поход");
        trip.setStartDate(LocalDate.parse("2026-06-01"));
        trip.setEndDate(LocalDate.parse("2026-06-02"));
        trip.setDefaultPeople(2);
        day1 = day(DAY_1, "2026-06-01");
        day2 = day(DAY_2, "2026-06-02");
        trip.setDays(new LinkedHashSet<>(List.of(day1, day2)));

        when(tripRepository.findByIdWithDaysAndMeals(TRIP_ID, USER_ID)).thenReturn(Optional.of(trip));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));
        when(tripMealRepository.saveAndFlush(any(TripMeal.class))).thenAnswer(i -> i.getArgument(0));
        when(substitutionRepository.findByTripIdAndRecipeId(any(), any())).thenReturn(List.of());
        // День читается из БД заново: после смены tripDay блюдо честно видно в новом дне.
        when(tripMealRepository.findByTripDayId(any())).thenAnswer(inv -> {
            Long dayId = inv.getArgument(0);
            return allMeals.stream()
                    .filter(m -> m.getTripDay() != null && m.getTripDay().getId().equals(dayId))
                    .toList();
        });
    }

    @Test
    void reorderWithinDayKeepsMealAndRenumbersDensely() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);
        TripMeal m2 = addMeal(day1, 102L, 1, 1);
        TripMeal m3 = addMeal(day1, 103L, 2, 2);

        TripMealResponse response = service.moveMeal(TRIP_ID, DAY_1, m3.getId(),
                new MealMoveRequest(DAY_1, 0), USER_ID);

        assertThat(response.id()).as("перенос без delete+create: id блюда сохраняется").isEqualTo(m3.getId());
        assertThat(m3.getTripDay()).isSameAs(day1);
        assertThat(positionOf(m3)).isZero();
        assertThat(positionOf(m1)).isEqualTo(1);
        assertThat(positionOf(m2)).isEqualTo(2);
    }

    @Test
    void moveToAnotherDayMovesMealAndCompactsBothDays() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);
        TripMeal m2 = addMeal(day1, 102L, 1, 1);
        TripMeal m4 = addMeal(day2, 104L, 0, 0);
        TripMeal m5 = addMeal(day2, 105L, 1, 1);

        service.moveMeal(TRIP_ID, DAY_1, m1.getId(), new MealMoveRequest(DAY_2, 1), USER_ID);

        assertThat(m1.getTripDay()).as("блюдо переехало в целевой день").isSameAs(day2);
        assertThat(positionOf(m4)).isZero();
        assertThat(positionOf(m1)).isEqualTo(1);
        assertThat(positionOf(m5)).isEqualTo(2);
        assertThat(positionOf(m2)).as("исходный день уплотнён").isZero();
    }

    @Test
    void positionBeyondEndIsClampedToLastSlot() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);
        TripMeal m2 = addMeal(day2, 102L, 0, 0);

        service.moveMeal(TRIP_ID, DAY_1, m1.getId(), new MealMoveRequest(DAY_2, 99), USER_ID);

        assertThat(positionOf(m2)).isZero();
        assertThat(positionOf(m1)).as("99 зажато в конец дня").isEqualTo(1);
    }

    @Test
    void foreignTripIsNotFoundAndUntouched() {
        when(tripRepository.findByIdWithDaysAndMeals(TRIP_ID, USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.moveMeal(TRIP_ID, DAY_1, 1L,
                new MealMoveRequest(DAY_2, 0), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Trip not found");

        verify(tripMealRepository, never()).saveAndFlush(any(TripMeal.class));
    }

    @Test
    void mealFromAnotherDayIsNotFound() {
        TripMeal inDay2 = addMeal(day2, 101L, 0, 0);

        assertThatThrownBy(() -> service.moveMeal(TRIP_ID, DAY_1, inDay2.getId(),
                new MealMoveRequest(DAY_2, 0), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Meal not found");

        verify(tripMealRepository, never()).saveAndFlush(any(TripMeal.class));
    }

    @Test
    void targetDayOfAnotherTripIsNotFound() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);

        assertThatThrownBy(() -> service.moveMeal(TRIP_ID, DAY_1, m1.getId(),
                new MealMoveRequest(999L, 0), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Day not found");

        verify(tripMealRepository, never()).saveAndFlush(any(TripMeal.class));
    }

    @Test
    void referentialIntegrityViolationIsReportedAsConflict() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);
        when(tripMealRepository.saveAndFlush(any(TripMeal.class)))
                .thenThrow(new DataIntegrityViolationException("FK violation"));

        assertThatThrownBy(() -> service.moveMeal(TRIP_ID, DAY_1, m1.getId(),
                new MealMoveRequest(DAY_2, 0), USER_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("MOVE_BLOCKED");
    }

    @Test
    void moveRevokesMenuAndShoppingApproval() {
        TripMeal m1 = addMeal(day1, 101L, 0, 0);
        trip.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        trip.setShoppingApprovedAt(LocalDateTime.parse("2026-05-02T10:00:00"));

        service.moveMeal(TRIP_ID, DAY_1, m1.getId(), new MealMoveRequest(DAY_2, 0), USER_ID);

        assertThat(trip.getMenuApprovedAt()).isNull();
        assertThat(trip.getShoppingApprovedAt()).isNull();
    }

    // --- helpers ---

    private TripDay day(Long id, String date) {
        TripDay day = new TripDay();
        day.setId(id);
        day.setTrip(trip);
        day.setDayDate(LocalDate.parse(date));
        day.setMeals(new LinkedHashSet<>());
        return day;
    }

    private TripMeal addMeal(TripDay day, Long id, int sortOrder, Integer position) {
        Recipe recipe = new Recipe();
        recipe.setId(id + 1000);
        recipe.setName("Блюдо " + id);
        TripMeal meal = new TripMeal();
        meal.setId(id);
        meal.setTripDay(day);
        meal.setMealType(MealType.LUNCH);
        meal.setRecipe(recipe);
        meal.setSortOrder(sortOrder);
        meal.setPosition(position);
        day.getMeals().add(meal);
        allMeals.add(meal);
        return meal;
    }

    private static Integer positionOf(TripMeal meal) {
        return meal.getPosition();
    }
}

package com.provision.service;

import com.provision.dto.trip.ManualItemMoveRequest;
import com.provision.dto.trip.ManualItemRequest;
import com.provision.dto.trip.ManualItemResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripManualItem;
import com.provision.entity.UnitOfMeasure;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripDayRepository;
import com.provision.repository.TripManualItemRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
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
 * k3059 (§7а): перенос/перестановка ручной позиции закупки.
 *
 * <p>Эффект: позиция остаётся той же строкой (id), день меняется на целевой
 * (null - на весь поход), группы плотно перенумеровываются, новая строка идёт
 * в конец, утверждения меню/закупки снимаются. Чужое - 404, связь в БД - 409.</p>
 */
class TripManualItemMoveTest {

    private static final Long TRIP_ID = 1L;
    private static final Long USER_ID = 7L;
    private static final Long DAY_1 = 5L;
    private static final Long DAY_2 = 6L;

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final TripDayRepository tripDayRepository = mock(TripDayRepository.class);
    private final IngredientRepository ingredientRepository = mock(IngredientRepository.class);
    private final TripManualItemRepository manualItemRepository = mock(TripManualItemRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);

    private final TripManualItemService service = new TripManualItemService(
            tripRepository, tripDayRepository, ingredientRepository, manualItemRepository, userRepository);

    private final List<TripManualItem> allItems = new ArrayList<>();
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

        when(tripRepository.findByIdAndUserId(TRIP_ID, USER_ID)).thenReturn(Optional.of(trip));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));
        when(tripDayRepository.findById(DAY_1)).thenReturn(Optional.of(day1));
        when(tripDayRepository.findById(DAY_2)).thenReturn(Optional.of(day2));
        when(manualItemRepository.saveAndFlush(any(TripManualItem.class))).thenAnswer(i -> i.getArgument(0));
        // Тот же список, что в БД: после setDay позиция честно видна в новой группе.
        when(manualItemRepository.findByTripIdWithRefs(TRIP_ID)).thenAnswer(inv -> List.copyOf(allItems));
    }

    @Test
    void reorderWithinGroupRenumbersDensely() {
        TripManualItem a = addItem(day1, 101L, 0);
        TripManualItem b = addItem(day1, 102L, 1);
        TripManualItem c = addItem(day1, 103L, 2);

        ManualItemResponse response = service.moveItem(TRIP_ID, c.getId(),
                new ManualItemMoveRequest(DAY_1, 0), USER_ID);

        assertThat(response.id()).isEqualTo(c.getId());
        assertThat(c.getDay()).isSameAs(day1);
        assertThat(c.getPosition()).isZero();
        assertThat(a.getPosition()).isEqualTo(1);
        assertThat(b.getPosition()).isEqualTo(2);
    }

    @Test
    void moveToAnotherDayMovesItemAndCompactsBothGroups() {
        TripManualItem a = addItem(day1, 101L, 0);
        TripManualItem b = addItem(day1, 102L, 1);
        TripManualItem d = addItem(day2, 104L, 0);

        service.moveItem(TRIP_ID, a.getId(), new ManualItemMoveRequest(DAY_2, 0), USER_ID);

        assertThat(a.getDay()).isSameAs(day2);
        assertThat(a.getPosition()).isZero();
        assertThat(d.getPosition()).isEqualTo(1);
        assertThat(b.getPosition()).as("исходная группа уплотнена").isZero();
    }

    @Test
    void moveToWholeTripClearsDay() {
        TripManualItem a = addItem(day1, 101L, 0);

        service.moveItem(TRIP_ID, a.getId(), new ManualItemMoveRequest(null, 0), USER_ID);

        assertThat(a.getDay()).as("null = позиция на весь поход").isNull();
        assertThat(a.getPosition()).isZero();
    }

    @Test
    void positionBeyondEndIsClampedToLastSlot() {
        TripManualItem a = addItem(day1, 101L, 0);
        TripManualItem b = addItem(day2, 102L, 0);

        service.moveItem(TRIP_ID, a.getId(), new ManualItemMoveRequest(DAY_2, 99), USER_ID);

        assertThat(b.getPosition()).isZero();
        assertThat(a.getPosition()).isEqualTo(1);
    }

    @Test
    void newItemGoesToTheEndOfItsGroup() {
        addItem(day1, 101L, 0);
        addItem(day1, 102L, 1);
        Ingredient ingredient = ingredient(500L);
        when(ingredientRepository.findById(500L)).thenReturn(Optional.of(ingredient));
        when(ingredientRepository.findByTripIdAndSnapshotOf(TRIP_ID, 500L)).thenReturn(Optional.empty());
        when(userRepository.findById(USER_ID)).thenReturn(Optional.empty());
        when(manualItemRepository.save(any(TripManualItem.class))).thenAnswer(i -> {
            TripManualItem saved = i.getArgument(0);
            saved.setId(900L);
            allItems.add(saved);
            return saved;
        });

        ManualItemResponse created = service.addItem(TRIP_ID,
                new ManualItemRequest(DAY_1, 500L, BigDecimal.ONE, null), USER_ID);

        assertThat(created.position()).as("новая строка - в конец дня, а не в начало").isEqualTo(2);
    }

    @Test
    void foreignItemIsNotFound() {
        TripManualItem item = addItem(day1, 101L, 0);
        Trip other = new Trip();
        other.setId(TRIP_ID + 1);
        when(manualItemRepository.findById(item.getId())).thenReturn(Optional.of(item));
        // item принадлежит TRIP_ID, а запрос идёт по чужому походу
        when(tripRepository.findByIdAndUserId(TRIP_ID + 1, USER_ID)).thenReturn(Optional.of(other));

        assertThatThrownBy(() -> service.moveItem(TRIP_ID + 1, item.getId(),
                new ManualItemMoveRequest(DAY_1, 0), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Manual item not found");

        verify(manualItemRepository, never()).saveAndFlush(any(TripManualItem.class));
    }

    @Test
    void dayOfAnotherTripIsNotFound() {
        TripManualItem item = addItem(day1, 101L, 0);
        TripDay foreignDay = day(999L, "2026-07-01");
        foreignDay.setTrip(foreignTrip());
        when(tripDayRepository.findById(999L)).thenReturn(Optional.of(foreignDay));

        assertThatThrownBy(() -> service.moveItem(TRIP_ID, item.getId(),
                new ManualItemMoveRequest(999L, 0), USER_ID))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Trip day not found");

        verify(manualItemRepository, never()).saveAndFlush(any(TripManualItem.class));
    }

    @Test
    void referentialIntegrityViolationIsReportedAsConflict() {
        TripManualItem item = addItem(day1, 101L, 0);
        when(manualItemRepository.saveAndFlush(any(TripManualItem.class)))
                .thenThrow(new DataIntegrityViolationException("FK violation"));

        assertThatThrownBy(() -> service.moveItem(TRIP_ID, item.getId(),
                new ManualItemMoveRequest(DAY_2, 0), USER_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("MOVE_BLOCKED");
    }

    @Test
    void moveRevokesMenuAndShoppingApproval() {
        TripManualItem item = addItem(day1, 101L, 0);
        trip.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        trip.setShoppingApprovedAt(LocalDateTime.parse("2026-05-02T10:00:00"));

        service.moveItem(TRIP_ID, item.getId(), new ManualItemMoveRequest(DAY_2, 0), USER_ID);

        assertThat(trip.getMenuApprovedAt()).isNull();
        assertThat(trip.getShoppingApprovedAt()).isNull();
    }

    // --- helpers ---

    private TripDay day(Long id, String date) {
        TripDay day = new TripDay();
        day.setId(id);
        day.setTrip(trip);
        day.setDayDate(LocalDate.parse(date));
        return day;
    }

    private Trip foreignTrip() {
        Trip other = new Trip();
        other.setId(TRIP_ID + 1);
        return other;
    }

    private TripManualItem addItem(TripDay day, Long id, Integer position) {
        TripManualItem item = TripManualItem.builder()
                .id(id)
                .trip(trip)
                .day(day)
                .ingredient(ingredient(id + 1000))
                .amount(BigDecimal.ONE)
                .position(position)
                .createdAt(LocalDateTime.parse("2026-06-01T10:00:00"))
                .build();
        allItems.add(item);
        when(manualItemRepository.findById(id)).thenReturn(Optional.of(item));
        return item;
    }

    private static Ingredient ingredient(Long id) {
        Ingredient ingredient = new Ingredient();
        ingredient.setId(id);
        ingredient.setName("Продукт " + id);
        ingredient.setUnit(UnitOfMeasure.PCS);
        return ingredient;
    }
}

package com.provision.service;

import com.provision.dto.trip.TripPriceOverrideRequest;
import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.entity.TripPriceOverride;
import com.provision.entity.TripShoppingExclusion;
import com.provision.entity.UnitOfMeasure;
import com.provision.entity.User;
import com.provision.exception.ConflictException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripPriceOverrideRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.TripShoppingExclusionRepository;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

import java.math.BigDecimal;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * P0 10.12.2026: «чеки на исключённых позициях молча игнорируются».
 *
 * Факт из API: PUT /trips/2/price-overrides/280 (исключённая «Вода питьевая») → 200,
 * но progress не меняется (facts=0), т.е. чек принят и нигде не посчитан. Ловушка
 * контракта: пользователь вводит сумму и видит «ничего не заполнено».
 *
 * Решение: сервис отклоняет чек по глобально исключённой позиции — 409
 * EXCLUDED_FROM_SHOPPING с понятным текстом. DELETE (снять старый чек) и
 * по-дневные исключения не блокируются: позиция остаётся в закупке.
 */
@DisplayName("P0: чек на исключённую из закупки позицию отклоняется")
class TripPriceOverrideExcludedTest {

    private static final Long TRIP_ID = 2L;
    private static final Long USER_ID = 7L;
    private static final Long GLOBAL_ID = 280L;
    private static final Long SNAPSHOT_ID = 628L;

    @Mock private TripPriceOverrideRepository overrideRepository;
    @Mock private TripRepository tripRepository;
    @Mock private IngredientRepository ingredientRepository;
    @Mock private UserRepository userRepository;
    @Mock private TripShoppingExclusionRepository exclusionRepository;

    private TripPriceOverrideService service;

    private User user;
    private Trip trip;
    private Ingredient global;
    private Ingredient snapshot;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new TripPriceOverrideService(
                overrideRepository, tripRepository, ingredientRepository, userRepository, exclusionRepository);

        user = User.builder().id(USER_ID).email("review@provision.app").build();
        trip = Trip.builder().id(TRIP_ID).user(user).build();
        global = Ingredient.builder().id(GLOBAL_ID).name("Вода питьевая").unit(UnitOfMeasure.L).build();
        snapshot = Ingredient.builder().id(SNAPSHOT_ID).name("Вода питьевая")
                .unit(UnitOfMeasure.L).tripId(TRIP_ID).snapshotOf(GLOBAL_ID).build();

        lenient().when(tripRepository.findById(TRIP_ID)).thenReturn(Optional.of(trip));
        lenient().when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        lenient().when(ingredientRepository.findById(GLOBAL_ID)).thenReturn(Optional.of(global));
        lenient().when(ingredientRepository.findByTripIdAndSnapshotOf(TRIP_ID, GLOBAL_ID))
                .thenReturn(Optional.of(snapshot));
        lenient().when(overrideRepository.findByTripIdAndIngredientId(TRIP_ID, SNAPSHOT_ID))
                .thenReturn(Optional.empty());
        // по умолчанию исключений нет
        lenient().when(exclusionRepository.findByTripIdAndIngredientIdAndDayDateIsNull(any(), any()))
                .thenReturn(Optional.empty());
        lenient().when(overrideRepository.save(any(TripPriceOverride.class)))
                .thenAnswer(inv -> inv.getArgument(0));
    }

    private TripPriceOverrideRequest req(String price) {
        return new TripPriceOverrideRequest(new BigDecimal(price), "чек");
    }

    @Test
    @DisplayName("глобально исключённая позиция (по trip-scoped копии) → 409 EXCLUDED_FROM_SHOPPING, чек не сохраняется")
    void excludedPositionRejected() {
        TripShoppingExclusion exclusion = TripShoppingExclusion.builder()
                .trip(trip).ingredient(snapshot).dayDate(null).build();
        when(exclusionRepository.findByTripIdAndIngredientIdAndDayDateIsNull(TRIP_ID, SNAPSHOT_ID))
                .thenReturn(Optional.of(exclusion));

        assertThatThrownBy(() -> service.createOrUpdateOverride(TRIP_ID, GLOBAL_ID, req("12.50"), USER_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("EXCLUDED_FROM_SHOPPING")
                .hasMessageContaining("Вода питьевая");
        verify(overrideRepository, never()).save(any(TripPriceOverride.class));
    }

    @Test
    @DisplayName("исключение записано на ГЛОБАЛЬНЫЙ id (legacy) → тоже 409: сравниваем оба id")
    void legacyGlobalExclusionRejected() {
        TripShoppingExclusion exclusion = TripShoppingExclusion.builder()
                .trip(trip).ingredient(global).dayDate(null).build();
        when(exclusionRepository.findByTripIdAndIngredientIdAndDayDateIsNull(TRIP_ID, GLOBAL_ID))
                .thenReturn(Optional.of(exclusion));

        assertThatThrownBy(() -> service.createOrUpdateOverride(TRIP_ID, GLOBAL_ID, req("12.50"), USER_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("EXCLUDED_FROM_SHOPPING");
        verify(overrideRepository, never()).save(any(TripPriceOverride.class));
    }

    @Test
    @DisplayName("включённая позиция → чек сохраняется (прежнее поведение)")
    void includedPositionAccepted() {
        var saved = service.createOrUpdateOverride(TRIP_ID, GLOBAL_ID, req("12.50"), USER_ID);

        assertThat(saved.actualPrice()).isEqualByComparingTo("12.50");
        assertThat(saved.ingredientId()).isEqualTo(SNAPSHOT_ID);
        verify(overrideRepository).save(any(TripPriceOverride.class));
    }

    @Test
    @DisplayName("по-дневное исключение не блокирует: позиция остаётся в закупке (меняется количество)")
    void dayScopedExclusionDoesNotBlock() {
        // findByTripIdAndIngredientIdAndDayDateIsNull возвращает пусто — день в другом методе
        var saved = service.createOrUpdateOverride(TRIP_ID, GLOBAL_ID, req("9.00"), USER_ID);
        assertThat(saved.actualPrice()).isEqualByComparingTo("9.00");
    }
}

package com.provision.service;

import com.provision.dto.trip.TripResponse;
import com.provision.entity.Trip;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripIngredientSubstitutionRepository;
import com.provision.repository.TripDayRepository;
import com.provision.repository.TripManualItemRepository;
import com.provision.repository.TripMealRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * B3 (#9): «Закупка по умолчанию не подтверждена после согласования меню.
 * Должна быть кнопка подтверждения закупки, аналогичная подтверждению меню».
 *
 * Семантика toggle закупки (этап ③):
 *  - null → подтверждена → снята;
 *  - закупку нельзя подтвердить, пока не утверждено меню → 409 ConflictException;
 *  - чужая поездка → 404 NotFoundException (как у прочих мутаций похода).
 */
class TripShoppingApprovalTest {

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final TripService service = new TripService(
            tripRepository,
            mock(TripDayRepository.class),
            mock(TripMealRepository.class),
            mock(TripIngredientSubstitutionRepository.class),
            mock(UserRepository.class),
            mock(RecipeRepository.class),
            mock(TripManualItemRepository.class),
            mock(TripCatalogSnapshotService.class),
            mock(TripProgressService.class));

    private Trip trip() {
        Trip t = new Trip();
        t.setId(1L);
        t.setName("T");
        t.setStartDate(LocalDate.parse("2026-06-01"));
        t.setEndDate(LocalDate.parse("2026-06-02"));
        t.setDefaultPeople(2);
        return t;
    }

    @Test
    void approvesThenRevokesShopping() {
        Trip t = trip();
        t.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        when(tripRepository.findByIdWithDaysAndMeals(1L, 7L)).thenReturn(Optional.of(t));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));

        TripResponse first = service.toggleShoppingApproval(1L, 7L);
        assertThat(first.shoppingApproved()).isTrue();
        assertThat(t.getShoppingApprovedAt()).isNotNull();

        TripResponse second = service.toggleShoppingApproval(1L, 7L);
        assertThat(second.shoppingApproved()).isFalse();
        assertThat(t.getShoppingApprovedAt()).isNull();
    }

    @Test
    void menuApprovalDoesNotImplyShoppingApproval() {
        // Утверждённое меню само по себе НЕ подтверждает закупку — это разные этапы.
        Trip t = trip();
        t.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        when(tripRepository.findByIdWithDaysAndMeals(1L, 7L)).thenReturn(Optional.of(t));

        TripResponse resp = service.getTrip(1L, 7L);

        assertThat(resp.menuApproved()).isTrue();
        assertThat(resp.shoppingApproved()).isFalse();
    }

    @Test
    void cannotApproveShoppingBeforeMenu() {
        Trip t = trip(); // меню не утверждено
        when(tripRepository.findByIdWithDaysAndMeals(1L, 7L)).thenReturn(Optional.of(t));

        assertThatThrownBy(() -> service.toggleShoppingApproval(1L, 7L))
                .isInstanceOf(ConflictException.class);
        assertThat(t.getShoppingApprovedAt()).isNull();
    }

    @Test
    void canRevokeShoppingEvenIfMenuWasRevokedLater() {
        // Снять подтверждение можно всегда — обратная операция не блокируется.
        Trip t = trip();
        t.setShoppingApprovedAt(LocalDateTime.parse("2026-05-02T10:00:00"));
        t.setMenuApprovedAt(null);
        when(tripRepository.findByIdWithDaysAndMeals(1L, 7L)).thenReturn(Optional.of(t));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));

        TripResponse resp = service.toggleShoppingApproval(1L, 7L);

        assertThat(resp.shoppingApproved()).isFalse();
    }

    @Test
    void foreignTripNotFound() {
        when(tripRepository.findByIdWithDaysAndMeals(1L, 99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.toggleShoppingApproval(1L, 99L))
                .isInstanceOf(NotFoundException.class);
    }
}

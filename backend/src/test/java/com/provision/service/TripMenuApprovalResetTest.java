package com.provision.service;

import com.provision.dto.trip.TripDayResponse;
import com.provision.dto.trip.TripDayUpdateRequest;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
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
import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * B2 (#8): любая мутация состава/продуктов снимает утверждение меню.
 *
 * Отдельный случай — смена числа людей по дню (updateDay / TripDayUpdateRequest):
 * порции и закупка пересчитываются, значит утверждённое меню больше не отражает
 * действительность и флаг должен сняться. Раньше updateDay его не трогал.
 */
class TripMenuApprovalResetTest {

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final TripDayRepository tripDayRepository = mock(TripDayRepository.class);
    private final TripService service = new TripService(
            tripRepository,
            tripDayRepository,
            mock(TripMealRepository.class),
            mock(TripIngredientSubstitutionRepository.class),
            mock(UserRepository.class),
            mock(RecipeRepository.class),
            mock(TripManualItemRepository.class),
            mock(TripCatalogSnapshotService.class),
            mock(TripProgressService.class));

    private Trip tripWithDay(Long dayId) {
        Trip t = new Trip();
        t.setId(1L);
        t.setName("T");
        t.setStartDate(LocalDate.parse("2026-06-01"));
        t.setEndDate(LocalDate.parse("2026-06-02"));
        t.setDefaultPeople(2);
        // меню уже утверждено — мутация должна это снять
        t.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));

        TripDay day = new TripDay();
        day.setId(dayId);
        day.setDayDate(LocalDate.parse("2026-06-01"));
        t.setDays(new java.util.LinkedHashSet<>(java.util.Set.of(day)));
        return t;
    }

    @Test
    void changeDayPeopleRevokesMenuApproval() {
        Trip t = tripWithDay(5L);
        when(tripRepository.findByIdWithDaysAndMeals(1L, 7L)).thenReturn(Optional.of(t));
        when(tripDayRepository.save(any(TripDay.class))).thenAnswer(i -> i.getArgument(0));
        when(tripRepository.save(any(Trip.class))).thenAnswer(i -> i.getArgument(0));

        TripDayUpdateRequest request = new TripDayUpdateRequest(6);
        @SuppressWarnings("unused")
        TripDayResponse response = service.updateDay(1L, 5L, request, 7L);

        assertThat(t.getMenuApprovedAt())
                .as("смена людей по дню снимает утверждение меню")
                .isNull();
    }
}

package com.provision.service;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.Trip;
import com.provision.entity.UnitOfMeasure;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12 (A3): логика цен похода вынесена в сервис из контроллера.
 * Проверяем ownership и выбор среза цен (trip-снапшоты vs глобальный fallback).
 */
class TripPriceServiceTest {

    private final TripRepository tripRepository = mock(TripRepository.class);
    private final IngredientRepository ingredientRepository = mock(IngredientRepository.class);
    private final IngredientPriceRepository priceRepository = mock(IngredientPriceRepository.class);
    private final TripPriceService service =
            new TripPriceService(tripRepository, ingredientRepository, priceRepository);

    private static IngredientPrice price(long id, long ingredientId, String name) {
        return IngredientPrice.builder()
                .id(id)
                .ingredient(Ingredient.builder()
                        .id(ingredientId).name(name).unit(UnitOfMeasure.KG).build())
                .pricePerUnit(new BigDecimal("100.00"))
                .currency("RUB")
                .effectiveFrom(LocalDate.of(2026, 1, 1))
                .createdAt(LocalDateTime.of(2026, 1, 1, 10, 0))
                .build();
    }

    @Test
    @DisplayName("чужой поход → 404, цены не читаются")
    void rejectsForeignTrip() {
        when(tripRepository.findByIdAndUserId(1L, 2L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getTripPrices(1L, null, 2L))
                .isInstanceOf(NotFoundException.class);
        verifyNoInteractions(priceRepository);
    }

    @Test
    @DisplayName("без trip-снапшотов → глобальный срез, сортировка по ingredientId")
    void fallsBackToGlobalPrices() {
        LocalDate asOf = LocalDate.of(2026, 2, 1);
        when(tripRepository.findByIdAndUserId(1L, 2L)).thenReturn(Optional.of(Trip.builder().id(1L).build()));
        when(ingredientRepository.findByTripId(1L)).thenReturn(List.of());
        when(priceRepository.findLatestGlobalPricesAsOf(asOf))
                .thenReturn(List.of(price(2, 20, "B"), price(1, 10, "A")));

        List<IngredientPriceResponse> result = service.getTripPrices(1L, asOf, 2L);

        assertThat(result).extracting(IngredientPriceResponse::ingredientId).containsExactly(10L, 20L);
        verify(priceRepository, never()).findLatestPricesAsOfForIngredients(any(), any());
    }

    @Test
    @DisplayName("trip-снапшоты → цены по их id, глобальный срез не трогается")
    void usesSnapshotIds() {
        LocalDate asOf = LocalDate.of(2026, 2, 1);
        Ingredient snapshot = Ingredient.builder().id(5L).build();
        when(tripRepository.findByIdAndUserId(1L, 2L)).thenReturn(Optional.of(Trip.builder().id(1L).build()));
        when(ingredientRepository.findByTripId(1L)).thenReturn(List.of(snapshot));
        when(priceRepository.findLatestPricesAsOfForIngredients(asOf, List.of(5L)))
                .thenReturn(List.of(price(1, 5, "Snap")));

        List<IngredientPriceResponse> result = service.getTripPrices(1L, asOf, 2L);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).ingredientId()).isEqualTo(5L);
        verify(priceRepository, never()).findLatestGlobalPricesAsOf(any());
    }
}

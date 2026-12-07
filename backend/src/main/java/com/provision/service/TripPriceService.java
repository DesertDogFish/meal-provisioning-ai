package com.provision.service;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

/**
 * V20: цены КОНКРЕТНОГО похода — по trip-scoped копиям продуктов (замороженный план).
 *
 * <p>Вынесено из {@code TripPriceController} (аудит 2026-12, A3): транзакционная
 * граница должна быть в сервисе, контроллер остаётся тонким.</p>
 */
@Service
@RequiredArgsConstructor
public class TripPriceService {

    private final TripRepository tripRepository;
    private final IngredientRepository ingredientRepository;
    private final IngredientPriceRepository priceRepository;

    @Transactional(readOnly = true)
    public List<IngredientPriceResponse> getTripPrices(Long tripId, LocalDate asOf, Long userId) {
        tripRepository.findByIdAndUserId(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        LocalDate cutoff = asOf != null ? asOf : LocalDate.now();
        List<Long> snapshotIds = ingredientRepository.findByTripId(tripId).stream()
                .map(Ingredient::getId)
                .toList();

        List<IngredientPrice> latest = snapshotIds.isEmpty()
                ? priceRepository.findLatestGlobalPricesAsOf(cutoff)
                : priceRepository.findLatestPricesAsOfForIngredients(cutoff, snapshotIds);

        return latest.stream()
                .map(p -> new IngredientPriceResponse(
                        p.getId(),
                        p.getIngredient().getId(),
                        p.getIngredient().getName(),
                        p.getPricePerUnit(),
                        p.getCurrency(),
                        p.getEffectiveFrom(),
                        p.getCreatedAt()))
                .sorted(Comparator.comparing(IngredientPriceResponse::ingredientId))
                .toList();
    }
}

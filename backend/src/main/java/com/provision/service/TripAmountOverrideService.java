package com.provision.service;

import com.provision.dto.trip.TripAmountOverrideRequest;
import com.provision.dto.trip.TripAmountOverrideResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.entity.TripAmountOverride;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripAmountOverrideRepository;
import com.provision.repository.TripRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * k1681 (10.12.2026): «правка количества» в ② — оверрайд рассчитанного
 * количества продукта в закупке. Сами расчёты остаются на клиенте
 * (`deriveTripView`), сервер хранит только ручные правки: одна строка на
 * (поход, продукт), сброс — DELETE. Владелец — тот же, что у остальных
 * под-ресурсов похода (чужой поход = 404).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripAmountOverrideService {

    private final TripAmountOverrideRepository overrideRepository;
    private final TripRepository tripRepository;
    private final IngredientRepository ingredientRepository;

    @Transactional(readOnly = true)
    public List<TripAmountOverrideResponse> getOverrides(Long tripId, Long userId) {
        requireOwner(tripId, userId);
        return overrideRepository.findByTripId(tripId).stream()
                .map(o -> new TripAmountOverrideResponse(o.getIngredient().getId(), o.getAmount()))
                .toList();
    }

    @Transactional
    public TripAmountOverrideResponse setOverride(
            Long tripId, Long ingredientId, TripAmountOverrideRequest request, Long userId) {
        Trip trip = requireOwner(tripId, userId);
        Ingredient ingredient = resolveIngredient(tripId, ingredientId);

        TripAmountOverride override = overrideRepository
                .findByTripIdAndIngredientId(tripId, ingredient.getId())
                .orElse(null);
        boolean changed = override == null
                || override.getAmount() == null
                || override.getAmount().compareTo(request.amount()) != 0;
        if (override == null) {
            override = TripAmountOverride.builder().trip(trip).ingredient(ingredient).build();
        }
        override.setAmount(request.amount());
        override = overrideRepository.save(override);
        // k1681: правка количества меняет состав закупки — утверждение снимается
        // (повтор PUT того же числа, например ретрай синка, — не снимает).
        if (changed) resetShoppingApproval(trip);
        log.info("Amount override set for trip {} ingredient {}: {}", tripId, ingredientId, request.amount());
        return new TripAmountOverrideResponse(override.getIngredient().getId(), override.getAmount());
    }

    @Transactional
    public void deleteOverride(Long tripId, Long ingredientId, Long userId) {
        Trip trip = requireOwner(tripId, userId);
        boolean existed = overrideRepository.findByTripIdAndIngredientId(tripId, ingredientId).isPresent();
        overrideRepository.deleteByTripIdAndIngredientId(tripId, ingredientId);
        // V20-паттерн (как в price-overrides): UI мог прислать глобальный id, а
        // строка записана на trip-scoped копию — снимаем обе.
        ingredientRepository.findById(ingredientId)
                .filter(i -> i.getTripId() == null)
                .flatMap(i -> ingredientRepository.findByTripIdAndSnapshotOf(tripId, i.getId()))
                .ifPresent(snap -> overrideRepository.deleteByTripIdAndIngredientId(tripId, snap.getId()));
        // k1681: возврат к расчётному количеству — тоже изменение закупки.
        if (existed) resetShoppingApproval(trip);
        log.info("Amount override cleared for trip {} ingredient {}", tripId, ingredientId);
    }

    /** k1681: любое реальное изменение количества снимает утверждение закупки. */
    private void resetShoppingApproval(Trip trip) {
        if (trip.getShoppingApprovedAt() != null) {
            // k1651: без бампа версии похода — тот же приём, что у суммы чека;
            // иначе правка состава конфликтует с каналом «взято» вне очереди.
            tripRepository.clearShoppingApproval(trip.getId());
        }
    }

    private Trip requireOwner(Long tripId, Long userId) {
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found"));
        if (!trip.getUser().getId().equals(userId)) {
            throw new NotFoundException("Trip not found");
        }
        return trip;
    }

    /** Та же нормализация, что у чеков: глобальный id → снепшот этого похода. */
    private Ingredient resolveIngredient(Long tripId, Long ingredientId) {
        Ingredient ingredient = ingredientRepository.findById(ingredientId)
                .orElseThrow(() -> new NotFoundException("Ingredient not found"));
        if (ingredient.getTripId() == null) {
            return ingredientRepository.findByTripIdAndSnapshotOf(tripId, ingredient.getId())
                    .orElse(ingredient);
        }
        if (!ingredient.getTripId().equals(tripId)) {
            throw new NotFoundException("Ingredient not found");
        }
        return ingredient;
    }
}

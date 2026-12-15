package com.provision.service;

import com.provision.dto.trip.TripPriceOverrideRequest;
import com.provision.dto.trip.TripPriceOverrideResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.entity.TripPriceOverride;
import com.provision.entity.User;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripPriceOverrideRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class TripPriceOverrideService {

    private final TripPriceOverrideRepository overrideRepository;
    private final TripRepository tripRepository;
    private final IngredientRepository ingredientRepository;
    private final UserRepository userRepository;
    /** P0 10.12.2026: чек по глобально исключённой позиции не считается — проверяем до записи. */
    private final com.provision.repository.TripShoppingExclusionRepository exclusionRepository;

    @Transactional(readOnly = true)
    public List<TripPriceOverrideResponse> getOverrides(Long tripId, Long userId) {
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found"));

        if (!trip.getUser().getId().equals(userId)) {
            throw new NotFoundException("Trip not found");
        }

        return overrideRepository.findByTripId(tripId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public TripPriceOverrideResponse createOrUpdateOverride(
            Long tripId,
            Long ingredientId,
            TripPriceOverrideRequest request,
            Long userId
    ) {
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found"));

        if (!trip.getUser().getId().equals(userId)) {
            throw new NotFoundException("Trip not found");
        }

        Ingredient ingredient = ingredientRepository.findById(ingredientId)
                .orElseThrow(() -> new NotFoundException("Ingredient not found"));

        if (ingredient.getTripId() == null) {
            ingredient = ingredientRepository.findByTripIdAndSnapshotOf(tripId, ingredient.getId())
                    .orElse(ingredient);
        } else if (!ingredient.getTripId().equals(tripId)) {
            throw new NotFoundException("Ingredient not found");
        }

        assertNotExcludedFromShopping(tripId, ingredient);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("User not found"));

        TripPriceOverride override = overrideRepository
                .findByTripIdAndIngredientId(tripId, ingredient.getId())
                .orElse(TripPriceOverride.builder()
                        .trip(trip)
                        .ingredient(ingredient)
                        .build());

        override.setActualPrice(request.actualPrice());
        override.setComment(request.comment());
        override.setUpdatedBy(user);

        override = overrideRepository.save(override);
        log.info("Created/updated price override for trip {} ingredient {}: {}",
                tripId, ingredientId, request.actualPrice());

        return toResponse(override);
    }

    @Transactional
    public void deleteOverride(Long tripId, Long ingredientId, Long userId) {
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found"));

        if (!trip.getUser().getId().equals(userId)) {
            throw new NotFoundException("Trip not found");
        }

        overrideRepository.deleteByTripIdAndIngredientId(tripId, ingredientId);
        ingredientRepository.findById(ingredientId)
                .filter(i -> i.getTripId() == null)
                .flatMap(i -> ingredientRepository.findByTripIdAndSnapshotOf(tripId, i.getId()))
                .ifPresent(snap -> overrideRepository.deleteByTripIdAndIngredientId(tripId, snap.getId()));
        log.info("Deleted price override for trip {} ingredient {}", tripId, ingredientId);
    }

    /**
     * Глобальное исключение из закупки (dayDate IS NULL) по этой позиции?
     * Проверяем и trip-scoped копию, и её глобальный продукт: исключения пишутся
     * тем id, который прислал клиент (новые — копия, legacy — глобальный).
     */
    private void assertNotExcludedFromShopping(Long tripId, Ingredient ingredient) {
        Long snapshotId = ingredient.getId();
        Long globalId = ingredient.getSnapshotOf() != null ? ingredient.getSnapshotOf() : snapshotId;
        boolean excluded = exclusionRepository
                .findByTripIdAndIngredientIdAndDayDateIsNull(tripId, snapshotId).isPresent()
                || (!java.util.Objects.equals(globalId, snapshotId) && exclusionRepository
                .findByTripIdAndIngredientIdAndDayDateIsNull(tripId, globalId).isPresent());
        if (excluded) {
            throw new ConflictException("EXCLUDED_FROM_SHOPPING: позиция «" + ingredient.getName()
                    + "» исключена из закупки — чек по ней не учитывается. "
                    + "Верните позицию в состав, чтобы ввести сумму.");
        }
    }

    private TripPriceOverrideResponse toResponse(TripPriceOverride override) {
        String unit = override.getIngredient() != null && override.getIngredient().getUnit() != null
                ? override.getIngredient().getUnit().name()
                : null;
        return new TripPriceOverrideResponse(
                override.getId(),
                override.getIngredient().getId(),
                override.getIngredient().getName(),
                unit,
                override.getActualPrice(),
                override.getCurrency(),
                override.getComment(),
                override.getUpdatedBy() != null ? override.getUpdatedBy().getEmail() : null,
                override.getUpdatedAt()
        );
    }
}

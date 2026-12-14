package com.provision.service;

import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripRepository;
import lombok.extern.slf4j.Slf4j;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Общая часть сервисов чеклиста («факт» и «взято»): владение походом, продукты, версия. */
@Slf4j
final class TripChecklistSupport {

    private TripChecklistSupport() {
    }

    static Trip getOwnedTrip(TripRepository tripRepository, Long tripId, Long userId) {
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("Trip not found"));
        if (!trip.getUser().getId().equals(userId)) {
            throw new NotFoundException("Trip not found");
        }
        return trip;
    }

    /** Проверяет продукты пачки ДО удаления старых строк: неизвестный id - 404 и откат. */
    static Map<Long, Ingredient> requireIngredients(
            IngredientRepository ingredientRepository, Collection<Long> ids,
            String checklist, Long tripId, Long userId) {
        Map<Long, Ingredient> found = ids.isEmpty()
                ? Map.of()
                : ingredientRepository.findAllById(ids).stream()
                        .collect(Collectors.toMap(Ingredient::getId, Function.identity()));
        if (found.size() < ids.size()) {
            List<Long> missing = ids.stream()
                    .filter(id -> !found.containsKey(id))
                    .toList();
            log.warn("Checklist {} replace rejected: tripId={}, userId={}, missingIngredientIds={}",
                    checklist, tripId, userId, missing);
            throw new NotFoundException("Ingredient not found: " + missing);
        }
        return found;
    }

    /** Версия похода: массовый UPDATE только колонки version, 0 строк - 409. */
    static Long bumpVersion(TripRepository tripRepository, Trip trip, Long tripId, Long expectedVersion) {
        Long currentVersion = trip.getVersion() == null ? 0L : trip.getVersion();
        int bumped = expectedVersion != null
                ? tripRepository.bumpVersionExpected(tripId, currentVersion)
                : tripRepository.bumpVersion(tripId);
        if (bumped == 0) {
            throw new ConflictException("CONCURRENT_MODIFICATION: данные похода изменились, повторите правку");
        }
        return currentVersion + 1;
    }
}

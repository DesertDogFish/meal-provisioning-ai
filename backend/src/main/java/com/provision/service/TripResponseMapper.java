package com.provision.service;

import com.provision.dto.trip.*;
import com.provision.entity.*;
import com.provision.repository.TripIngredientSubstitutionRepository;

import java.util.List;

/**
 * k1687 (R8): сборка ответов похода - вынесено из TripService.java.
 *
 * Статические методы без состояния: репозиторий подмен передаётся аргументом,
 * чтобы не менять конструктор TripService и не ломать тесты.
 */
final class TripResponseMapper {

    private TripResponseMapper() {
    }

    static TripResponse toResponse(Trip trip, TripProgressResponse progress, TripIngredientSubstitutionRepository substitutionRepository) {
        List<TripDayResponse> days = trip.getDays().stream()
                .map(day -> toDayResponse(day, substitutionRepository))
                .toList();

        return new TripResponse(
                trip.getId(),
                trip.getName(),
                trip.getStartDate(),
                trip.getEndDate(),
                trip.getDefaultPeople(),
                trip.getNotes(),
                trip.getKind(),
                trip.getMenuApprovedAt() != null,
                trip.getShoppingApprovedAt() != null,
                trip.getChecksGrandTotal(),
                trip.getCreatedAt(),
                days,
                progress
        );
    }

    static TripDayResponse toDayResponse(TripDay day, TripIngredientSubstitutionRepository substitutionRepository) {
        List<TripMealResponse> meals = day.getMeals().stream()
                .map(meal -> toMealResponse(meal, substitutionRepository))
                .toList();

        return new TripDayResponse(
                day.getId(),
                day.getDayDate(),
                day.getPeopleOverride(),
                meals
        );
    }

    static TripMealResponse toMealResponse(TripMeal meal, TripIngredientSubstitutionRepository substitutionRepository) {
        Long tripId = meal.getTripDay().getTrip().getId();
        boolean edited = !substitutionRepository
                .findByTripIdAndRecipeId(tripId, meal.getRecipe().getId()).isEmpty();
        return new TripMealResponse(
                meal.getId(),
                meal.getMealType(),
                meal.getRecipe().getId(),
                meal.getRecipe().getName(),
                meal.getPeopleOverride(),
                meal.getSortOrder(),
                meal.getPosition(),
                edited
        );
    }
}

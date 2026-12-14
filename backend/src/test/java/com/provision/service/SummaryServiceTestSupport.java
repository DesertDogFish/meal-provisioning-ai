package com.provision.service;

import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.Recipe;
import com.provision.entity.RecipeIngredient;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripMeal;
import com.provision.entity.UnitOfMeasure;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripIngredientSubstitutionRepository;
import com.provision.repository.TripRepository;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Optional;

import static org.mockito.Mockito.when;

/**
 * Общая основа тестов агрегации стоимости в закупке: SummaryService на моках
 * и одинаковые данные похода «гречка 0.1 KG на порцию, 2 дня по 4 человека».
 */
abstract class SummaryServiceTestSupport {

    protected SummaryService summaryService;

    @Mock
    protected TripRepository tripRepository;
    @Mock
    protected IngredientPriceRepository priceRepository;
    @Mock
    protected RecipeRepository recipeRepository;
    @Mock
    protected PriceResolutionService priceResolutionService;
    @Mock
    protected TripIngredientSubstitutionRepository substitutionRepository;
    protected TripIngredientEditService tripIngredientEditService;

    @BeforeEach
    void setUpSummaryService() {
        MockitoAnnotations.openMocks(this);
        when(priceResolutionService.getAllOverrides(org.mockito.ArgumentMatchers.anyLong()))
                .thenReturn(Collections.emptyMap());
        when(substitutionRepository.findByTripId(org.mockito.ArgumentMatchers.anyLong()))
                .thenReturn(Collections.emptyList());
        when(substitutionRepository.findAllEditsForTrip(org.mockito.ArgumentMatchers.anyLong()))
                .thenReturn(Collections.emptyList());
        tripIngredientEditService = new TripIngredientEditService(substitutionRepository, null);
        summaryService = new SummaryService(tripRepository, priceRepository, recipeRepository, priceResolutionService,
                substitutionRepository, tripIngredientEditService, null,
                new ShoppingListCalculator(priceRepository, priceResolutionService, tripIngredientEditService));
    }

    protected static Ingredient grechka() {
        return Ingredient.builder()
                .id(1L)
                .name("Гречка")
                .unit(UnitOfMeasure.KG)
                .build();
    }

    protected static IngredientPrice price(Ingredient ingredient, String effectiveFrom, String pricePerUnit) {
        return IngredientPrice.builder()
                .ingredient(ingredient)
                .effectiveFrom(LocalDate.parse(effectiveFrom))
                .pricePerUnit(new BigDecimal(pricePerUnit))
                .build();
    }

    /**
     * Поход 21-22 октября: два дня по 4 человека, в каждом дне одно блюдо из гречки
     * (0.1 KG на порцию). Мок чтения похода уже настроен.
     */
    protected Trip twoDayGrechkaTrip(Ingredient grechka) {
        Recipe recipe = Recipe.builder()
                .id(1L)
                .name("Гречка")
                .baseServings(1)
                .build();
        recipe.setIngredients(Arrays.asList(RecipeIngredient.builder()
                .ingredient(grechka)
                .amount(new BigDecimal("0.1"))
                .build()));
        Trip trip = Trip.builder()
                .id(1L)
                .startDate(LocalDate.of(2026, 10, 21))
                .endDate(LocalDate.of(2026, 10, 22))
                .defaultPeople(4)
                .build();
        trip.setDays(new LinkedHashSet<>(Arrays.asList(
                dayWithMeal(trip, 1L, "2026-10-21", recipe),
                dayWithMeal(trip, 2L, "2026-10-22", recipe))));
        when(tripRepository.findByIdWithDaysAndMeals(1L, 1L)).thenReturn(Optional.of(trip));
        return trip;
    }

    private static TripDay dayWithMeal(Trip trip, Long id, String date, Recipe recipe) {
        TripDay day = TripDay.builder()
                .id(id)
                .trip(trip)
                .dayDate(LocalDate.parse(date))
                .peopleOverride(null)
                .build();
        TripMeal meal = TripMeal.builder()
                .id(id)
                .tripDay(day)
                .recipe(recipe)
                .peopleOverride(null)
                .build();
        day.setMeals(new LinkedHashSet<>(Arrays.asList(meal)));
        return day;
    }
}

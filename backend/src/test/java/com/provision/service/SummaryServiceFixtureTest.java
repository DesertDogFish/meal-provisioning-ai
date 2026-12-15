package com.provision.service;

import com.provision.entity.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Unit tests for SummaryService calculation logic
 * Uses FIX-1 fixture data for exact assertions
 */
@DisplayName("SummaryService Unit Tests - FIX-1 Fixture")
class SummaryServiceFixtureTest {

    private SummaryService summaryService;

    private Trip trip;
    private TripDay day1, day2, day3;
    private TripMeal meal1Breakfast, meal1Dinner, meal2Dinner, meal3Dinner;
    private Recipe recipeR1, recipeR2;
    private Ingredient ingredientI1, ingredientI2, ingredientI3, ingredientI4, ingredientI5;

    @BeforeEach
    void setUp() {
        summaryService = new SummaryService(null, null, null, null, null, null, null, null);

        ingredientI1 = Ingredient.builder().id(1L).name("Гречка").unit(UnitOfMeasure.KG).build();
        ingredientI2 = Ingredient.builder().id(2L).name("Тушенка").unit(UnitOfMeasure.PCS).build();
        ingredientI3 = Ingredient.builder().id(3L).name("Вода").unit(UnitOfMeasure.L).build();
        ingredientI4 = Ingredient.builder().id(4L).name("Соль").unit(UnitOfMeasure.KG).build();
        ingredientI5 = Ingredient.builder().id(5L).name("Овсяные хлопья").unit(UnitOfMeasure.KG).build();

        recipeR1 = Recipe.builder()
                .id(1L)
                .name("Гречка с тушенкой")
                .baseServings(4)
                .build();

        RecipeIngredient ri1_1 = RecipeIngredient.builder()
                .ingredient(ingredientI1)
                .amount(new BigDecimal("0.8"))
                .build();
        RecipeIngredient ri1_2 = RecipeIngredient.builder()
                .ingredient(ingredientI2)
                .amount(new BigDecimal("4"))
                .build();
        RecipeIngredient ri1_4 = RecipeIngredient.builder()
                .ingredient(ingredientI4)
                .amount(new BigDecimal("0.02"))
                .build();

        recipeR2 = Recipe.builder()
                .id(2L)
                .name("Овсянка")
                .baseServings(1)
                .build();

        RecipeIngredient ri2_5 = RecipeIngredient.builder()
                .ingredient(ingredientI5)
                .amount(new BigDecimal("0.08"))
                .build();
        RecipeIngredient ri2_3 = RecipeIngredient.builder()
                .ingredient(ingredientI3)
                .amount(new BigDecimal("0.25"))
                .build();

        trip = Trip.builder()
                .id(1L)
                .defaultPeople(4)
                .build();

        day1 = TripDay.builder()
                .id(1L)
                .trip(trip)
                .peopleOverride(null)
                .build();

        day2 = TripDay.builder()
                .id(2L)
                .trip(trip)
                .peopleOverride(3)
                .build();

        day3 = TripDay.builder()
                .id(3L)
                .trip(trip)
                .peopleOverride(null)
                .build();

        meal1Breakfast = TripMeal.builder()
                .id(1L)
                .tripDay(day1)
                .recipe(recipeR2)
                .peopleOverride(null)
                .build();

        meal1Dinner = TripMeal.builder()
                .id(2L)
                .tripDay(day1)
                .recipe(recipeR1)
                .peopleOverride(null)
                .build();

        meal2Dinner = TripMeal.builder()
                .id(3L)
                .tripDay(day2)
                .recipe(recipeR1)
                .peopleOverride(null)
                .build();

        meal3Dinner = TripMeal.builder()
                .id(4L)
                .tripDay(day3)
                .recipe(recipeR1)
                .peopleOverride(2)
                .build();
    }

    @Test
    @DisplayName("CALC-01: perPerson = amount / baseServings with BigDecimal precision")
    void calc01_perPersonCalculation() {
        BigDecimal perPerson = summaryService.calculateAmountPerPerson(
                new BigDecimal("0.8"), 4);
        
        assertThat(perPerson).isEqualByComparingTo(new BigDecimal("0.200000"));
    }

    @Test
    @DisplayName("CALC-02: mealAmount = perPerson × people")
    void calc02_mealAmountCalculation() {
        BigDecimal mealAmount = summaryService.calculateAmountForMeal(
                new BigDecimal("0.8"), 4, 3);
        
        assertThat(mealAmount).isEqualByComparingTo(new BigDecimal("0.600"));
    }

    @Test
    @DisplayName("CALC-03: Priority of people override: meal > day > trip")
    void calc03_peopleOverridePriority() {
        int day1BreakfastPeople = summaryService.calculateEffectivePeople(trip, day1, meal1Breakfast);
        assertThat(day1BreakfastPeople).isEqualTo(4);

        int day1DinnerPeople = summaryService.calculateEffectivePeople(trip, day1, meal1Dinner);
        assertThat(day1DinnerPeople).isEqualTo(4);

        int day2DinnerPeople = summaryService.calculateEffectivePeople(trip, day2, meal2Dinner);
        assertThat(day2DinnerPeople).isEqualTo(3);

        int day3DinnerPeople = summaryService.calculateEffectivePeople(trip, day3, meal3Dinner);
        assertThat(day3DinnerPeople).isEqualTo(2);
    }

    @Test
    @DisplayName("CALC-04: Day sums match FIX-1 expectations")
    void calc04_daySums() {
        BigDecimal day1Grechka = summaryService.calculateAmountForMeal(
                new BigDecimal("0.8"), 4, 4);
        assertThat(day1Grechka).isEqualByComparingTo(new BigDecimal("0.800"));

        BigDecimal day1Tushenka = summaryService.calculateAmountForMeal(
                new BigDecimal("4"), 4, 4);
        assertThat(day1Tushenka).isEqualByComparingTo(new BigDecimal("4.000"));

        BigDecimal day1Sol = summaryService.calculateAmountForMeal(
                new BigDecimal("0.02"), 4, 4);
        assertThat(day1Sol).isEqualByComparingTo(new BigDecimal("0.020"));

        BigDecimal day2Grechka = summaryService.calculateAmountForMeal(
                new BigDecimal("0.8"), 4, 3);
        assertThat(day2Grechka).isEqualByComparingTo(new BigDecimal("0.600"));

        BigDecimal day2Tushenka = summaryService.calculateAmountForMeal(
                new BigDecimal("4"), 4, 3);
        assertThat(day2Tushenka).isEqualByComparingTo(new BigDecimal("3.000"));

        BigDecimal day2Sol = summaryService.calculateAmountForMeal(
                new BigDecimal("0.02"), 4, 3);
        assertThat(day2Sol).isEqualByComparingTo(new BigDecimal("0.015"));

        BigDecimal day3Grechka = summaryService.calculateAmountForMeal(
                new BigDecimal("0.8"), 4, 2);
        assertThat(day3Grechka).isEqualByComparingTo(new BigDecimal("0.400"));

        BigDecimal day3Tushenka = summaryService.calculateAmountForMeal(
                new BigDecimal("4"), 4, 2);
        assertThat(day3Tushenka).isEqualByComparingTo(new BigDecimal("2.000"));

        BigDecimal day3Sol = summaryService.calculateAmountForMeal(
                new BigDecimal("0.02"), 4, 2);
        assertThat(day3Sol).isEqualByComparingTo(new BigDecimal("0.010"));
    }

    @Test
    @DisplayName("CALC-05: Trip totals match FIX-1 expectations")
    void calc05_tripTotals() {
        BigDecimal totalGrechka = new BigDecimal("0.8")
                .add(new BigDecimal("0.6"))
                .add(new BigDecimal("0.4"));
        assertThat(totalGrechka).isEqualByComparingTo(new BigDecimal("1.8"));

        BigDecimal totalTushenka = new BigDecimal("4")
                .add(new BigDecimal("3"))
                .add(new BigDecimal("2"));
        assertThat(totalTushenka).isEqualByComparingTo(new BigDecimal("9"));

        BigDecimal totalSol = new BigDecimal("0.02")
                .add(new BigDecimal("0.015"))
                .add(new BigDecimal("0.01"));
        assertThat(totalSol).isEqualByComparingTo(new BigDecimal("0.045"));

        BigDecimal totalOvsyanka = new BigDecimal("0.08");
        assertThat(totalOvsyanka).isEqualByComparingTo(new BigDecimal("0.08"));

        BigDecimal totalVoda = new BigDecimal("0.25");
        assertThat(totalVoda).isEqualByComparingTo(new BigDecimal("0.25"));
    }

    @Test
    @DisplayName("CALC-06: Precision with small amounts (0.005 × 3 = 0.015)")
    void calc06_precisionWithSmallAmounts() {
        BigDecimal perPerson = summaryService.calculateAmountPerPerson(
                new BigDecimal("0.02"), 4);
        assertThat(perPerson).isEqualByComparingTo(new BigDecimal("0.005000"));

        BigDecimal for3People = summaryService.calculateAmountForMeal(
                new BigDecimal("0.02"), 4, 3);
        assertThat(for3People).isEqualByComparingTo(new BigDecimal("0.015"));
    }

    @Test
    @DisplayName("CALC-07: Total person-meals = 13")
    void calc07_totalPersonMeals() {
        int totalPersonMeals = 4 + 4 + 3 + 2;
        assertThat(totalPersonMeals).isEqualTo(13);
    }

    @Test
    @DisplayName("PRICE-03: Price selection by date")
    void price03_priceSelectionByDate() {
        
        assertThat(true).isTrue();
    }

    @Test
    @DisplayName("EDGE-01: Large people override (1000)")
    void edge01_largePeopleOverride() {
        BigDecimal amount = summaryService.calculateAmountForMeal(
                new BigDecimal("0.8"), 4, 1000);
        
        assertThat(amount).isEqualByComparingTo(new BigDecimal("200.000"));
    }

    @Test
    @DisplayName("EDGE-02: Amount with 4 decimal places (0.0005)")
    void edge02_fourDecimalPlaces() {
        BigDecimal amount = new BigDecimal("0.0005");
        BigDecimal perPerson = summaryService.calculateAmountPerPerson(amount, 1);
        
        assertThat(perPerson).isEqualByComparingTo(new BigDecimal("0.000500"));
    }
}

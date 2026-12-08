package com.provision.service;

import com.provision.dto.error.ErrorResponse;
import com.provision.entity.TripManualItem;
import com.provision.exception.ProductInUseConflictException;
import com.provision.repository.RecipeIngredientRepository;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripManualItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Проверки «продукт занят» для справочника (R8: вынесено из {@link ProductService}).
 *
 * <p>Наружу — только данные и списки для {@code ErrorResponse.usedIn}; решение, бросать
 * конфликт или нет, остаётся за вызывающим сервисом (у update и delete разные сообщения).</p>
 */
@Component
@RequiredArgsConstructor
public class ProductUsageChecker {

    private final RecipeIngredientRepository recipeIngredientRepository;
    private final RecipeRepository recipeRepository;
    private final TripManualItemRepository manualItemRepository;

    /** id рецептов, где занят продукт (пустой список — свободен). */
    public List<Long> recipeIdsUsing(Long ingredientId) {
        return recipeIngredientRepository.findRecipeIdsByIngredientId(ingredientId);
    }

    /**
     * FIX (P1, аудит Phase 11): один batch-запрос за названиями рецептов по id
     * (не N+1) и сборка списка для ErrorResponse.usedIn.
     */
    public List<ErrorResponse.UsedInResource> usedInRecipes(List<Long> recipeIds) {
        return recipeRepository.findAllById(recipeIds).stream()
                .map(r -> new ErrorResponse.UsedInResource("RECIPE", r.getId(), r.getName()))
                .toList();
    }

    /**
     * R3 (Fix-3): продукт, добавленный вручную в закупку похода (аптечка и т.п.),
     * тоже «занят» — 409 PRODUCT_IN_USE со списком походов.
     */
    public void assertNotUsedAsManualItem(Long ingredientId) {
        List<TripManualItem> manualRefs = manualItemRepository.findByIngredientId(ingredientId);
        if (manualRefs.isEmpty()) {
            return;
        }
        List<ErrorResponse.UsedInResource> usedInTrips = manualRefs.stream()
                .map(mi -> new ErrorResponse.UsedInResource(
                        "TRIP", mi.getTrip().getId(), mi.getTrip().getName()))
                .distinct()
                .toList();
        throw new ProductInUseConflictException(
                "PRODUCT_IN_USE: Product is used as manual item in trips",
                usedInTrips);
    }
}

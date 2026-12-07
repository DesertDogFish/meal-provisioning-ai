package com.provision.service;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.IngredientPrice;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.RecipeIngredientRepository;
import com.provision.repository.TripMealRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * P0-3 (real-режим): публичный read-only список цен для всех аутентифицированных.
 *
 * <p>Вынесено из {@code UserPriceController} (аудит 2026-12, A3): транзакционная
 * граница должна быть в сервисе, контроллер остаётся тонким.</p>
 */
@Service
@RequiredArgsConstructor
public class UserPriceService {

    private final IngredientPriceRepository priceRepository;
    private final TripMealRepository tripMealRepository;
    private final RecipeIngredientRepository recipeIngredientRepository;

    /**
     * Все актуальные цены (последний действующий срез на каждый ингредиент).
     * asOf — опциональная дата среза (например, дата начала похода), по умолчанию сегодня.
     */
    @Transactional(readOnly = true)
    public List<IngredientPriceResponse> getPrices(LocalDate asOf) {
        LocalDate cutoff = asOf != null ? asOf : LocalDate.now();
        // P1 (аудит): было priceRepository.findAll() — вся история цен в памяти.
        // Теперь последний срез на каждый ингредиент считается СУБД (DISTINCT ON),
        // а JOIN FETCH убирает N+1 на ingredient при маппинге.
        // V20: справочник цен — только глобальные продукты;
        // цены конкретного похода отдаёт GET /api/v1/trips/{tripId}/prices
        return toSortedResponses(priceRepository.findLatestGlobalPricesAsOf(cutoff));
    }

    /**
     * Цены, релевантные текущему пользователю: только те ингредиенты, которые
     * входят в рецепты блюд его походов. Ответ имеет тот же формат, что и /prices.
     */
    @Transactional(readOnly = true)
    public List<IngredientPriceResponse> getPricesRelevantToUserTrips(LocalDate asOf, Long userId) {
        LocalDate cutoff = asOf != null ? asOf : LocalDate.now();

        // 1. id рецептов всех блюд во всех походах пользователя (JPQL без lazy-обходов)
        Set<Long> recipeIds = new HashSet<>(tripMealRepository.findRecipeIdsByUserId(userId));

        if (recipeIds.isEmpty()) {
            return List.of();
        }

        // 2. ингредиенты этих рецептов
        Set<Long> relevantIngredientIds = recipeIngredientRepository
                .findByRecipeIdIn(new ArrayList<>(recipeIds)).stream()
                .map(ri -> ri.getIngredient().getId())
                .collect(Collectors.toSet());

        if (relevantIngredientIds.isEmpty()) {
            return List.of();
        }

        // 3. последние действующие срезы цен по этим ингредиентам
        //    (P1: фильтрация по set и DISTINCT ON — на стороне БД, не в Java)
        return toSortedResponses(priceRepository.findLatestPricesAsOfForIngredients(
                cutoff, relevantIngredientIds));
    }

    /**
     * P1 (аудит): агрегация «последний срез на ингредиент» перенесена в SQL
     * (findLatestPricesAsOf*), здесь остаётся только маппинг и стабильная сортировка
     * по ingredientId (тот же контракт ответа, что был у latestPerIngredient).
     */
    private static List<IngredientPriceResponse> toSortedResponses(List<IngredientPrice> latest) {
        return latest.stream()
                .map(UserPriceService::toResponse)
                .sorted(Comparator.comparing(IngredientPriceResponse::ingredientId))
                .toList();
    }

    private static IngredientPriceResponse toResponse(IngredientPrice price) {
        return new IngredientPriceResponse(
                price.getId(),
                price.getIngredient().getId(),
                price.getIngredient().getName(),
                price.getPricePerUnit(),
                price.getCurrency(),
                price.getEffectiveFrom(),
                price.getCreatedAt()
        );
    }
}

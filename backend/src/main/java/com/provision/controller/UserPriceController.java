package com.provision.controller;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.User;
import com.provision.service.UserPriceService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * P0-3 (real-режим): публичный read-only список цен для ВСЕХ аутентифицированных
 * пользователей.
 *
 * <p>Предыстория: фронтенд (TripDetailPage, PriceOverridesTab) грузил цены с
 * GET /admin/prices, которого на бэкенде не существует вовсе; реальный список
 * цен был только на /api/v1/admin/ingredient-prices и только для ADMIN.
 * В real-режиме любая страница похода падала с «Не удалось загрузить данные»,
 * причём даже после починки пути обычный USER получил бы 403.</p>
 *
 * <p>Эндпоинт лежит вне /api/v1/admin/**, поэтому SecurityConfig
 * ("anyRequest().authenticated()") открывает его всем залогиненным без
 * дополнительных правок конфигурации безопасности.</p>
 *
 * <p>Логика и транзакция — в {@link UserPriceService} (аудит 2026-12, A3).</p>
 */
@RestController
@RequestMapping("/api/v1/prices")
@RequiredArgsConstructor
public class UserPriceController {

    private final UserPriceService userPriceService;

    @GetMapping
    public List<IngredientPriceResponse> getPrices(@RequestParam(required = false) LocalDate asOf) {
        return userPriceService.getPrices(asOf);
    }

    /**
     * Цены, релевантные текущему пользователю: только те ингредиенты, которые
     * входят в рецепты блюд его походов. Ответ имеет тот же формат, что и /prices.
     */
    @GetMapping("/relevant-to-trips")
    public List<IngredientPriceResponse> getPricesRelevantToUserTrips(
            @RequestParam(required = false) LocalDate asOf,
            @AuthenticationPrincipal User user) {
        return userPriceService.getPricesRelevantToUserTrips(asOf, user.getId());
    }
}

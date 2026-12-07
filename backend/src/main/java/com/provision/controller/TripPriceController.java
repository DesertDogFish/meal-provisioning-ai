package com.provision.controller;

import com.provision.dto.ingredient.IngredientPriceResponse;
import com.provision.entity.User;
import com.provision.service.TripPriceService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * V20: цены КОНКРЕТНОГО похода — по trip-scoped копиям продуктов (замороженный план).
 * Формат ответа идентичен GET /api/v1/prices, чтобы вкладки похода (закупки, чеки)
 * могли потреблять его без изменений формы.
 *
 * <p>Fallback: у походов без снепшотов (созданы до V20 / сиды без snow-сервиса)
 * trip-scoped продуктов нет — отдаём глобальный срез, чтобы UI не ломался.</p>
 *
 * <p>Логика и транзакция — в {@link TripPriceService} (аудит 2026-12, A3).</p>
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}/prices")
@RequiredArgsConstructor
public class TripPriceController {

    private final TripPriceService tripPriceService;

    @GetMapping
    public List<IngredientPriceResponse> getTripPrices(
            @PathVariable Long tripId,
            @RequestParam(required = false) LocalDate asOf,
            @AuthenticationPrincipal User user
    ) {
        return tripPriceService.getTripPrices(tripId, asOf, user.getId());
    }
}

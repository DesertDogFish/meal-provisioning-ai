package com.provision.controller;

import com.provision.dto.trip.TripIngredientEditRequest;
import com.provision.dto.trip.TripIngredientEditResponse;
import com.provision.entity.User;
import com.provision.service.SubstitutionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Канонический маршрут пер-походных правок состава блюда (Фаза 14, N3).
 *
 * Фронт (`src/api/tripEdits.ts:42`) и мок зовут `GET/POST /api/v1/trips/{id}/ingredient-edits`
 * и `DELETE …/ingredient-edits/{editId}`. Раньше эти методы лежали в
 * {@link SubstitutionController} под `@RequestMapping("/api/v1/trips/{tripId}/substitutions")`,
 * из-за чего реальный вызов получал 404, а `tripLoader` глушил его `.catch(() => [])`:
 * правки состава не доезжали бесшумно. Здесь адрес совпадает с моком и фронтом.
 *
 * Старые адреса `/substitutions/ingredient-edits[/{id}]` остаются рабочими
 * (делегируют сюда) — внешние клиенты не ломаются.
 */
@RestController
@RequestMapping("/api/v1/trips/{tripId}")
@RequiredArgsConstructor
public class TripIngredientEditController {

    private final SubstitutionService substitutionService;

    /** GET /trips/{id}/ingredient-edits — все правки состава похода. */
    @GetMapping("/ingredient-edits")
    public List<TripIngredientEditResponse> getEdits(
            @PathVariable Long tripId,
            @AuthenticationPrincipal User user
    ) {
        return substitutionService.getEdits(tripId, user.getId());
    }

    /** POST /trips/{id}/ingredient-edits — создать замену/добавление/мягкое удаление. */
    @PostMapping("/ingredient-edits")
    @ResponseStatus(HttpStatus.CREATED)
    public TripIngredientEditResponse createEdit(
            @PathVariable Long tripId,
            @Valid @RequestBody TripIngredientEditRequest request,
            @AuthenticationPrincipal User user
    ) {
        return substitutionService.createEdit(tripId, request, user.getId());
    }

    /** DELETE /trips/{id}/ingredient-edits/{editId} — отменить правку (рецепт не менялся). */
    @DeleteMapping("/ingredient-edits/{editId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteEdit(
            @PathVariable Long tripId,
            @PathVariable Long editId,
            @AuthenticationPrincipal User user
    ) {
        substitutionService.deleteEdit(tripId, editId, user.getId());
    }
}
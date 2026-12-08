package com.provision.controller;

import com.provision.service.importcsv.RecipeImportService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * k694: импорт одного рецепта по URL — черновик + отчёт сопоставления состава.
 *
 * <p>Отличие от {@code POST /api/v1/admin/import/recipes} (пачка URL для робота):
 * здесь синхронный ответ содержит сам черновик — что распознали, что сматчили, что
 * осталось в очереди разбора. Ничего не публикуется: черновик лежит в тамбуре,
 * публикация — существующим approve.</p>
 */
@RestController
@RequestMapping("/api/v1/admin/recipes/import")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class RecipeDraftController {

    private final RecipeImportService importService;

    public record ImportUrlRequest(@NotBlank String url) {}

    @PostMapping(consumes = org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public RecipeImportService.DraftReport importDraft(@Valid @RequestBody ImportUrlRequest request) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR: нужен url");
        }
        return importService.importDraft(request.url());
    }
}

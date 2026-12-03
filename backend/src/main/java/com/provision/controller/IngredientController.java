package com.provision.controller;

import com.provision.dto.PageResponse;
import com.provision.dto.ingredient.IngredientImportRequest;
import com.provision.dto.ingredient.IngredientRequest;
import com.provision.dto.ingredient.IngredientResponse;
import com.provision.service.IngredientImportService;
import com.provision.service.IngredientService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/ingredients")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class IngredientController {

    private final IngredientService ingredientService;
    private final IngredientImportService ingredientImportService;

    /**
     * Задача product-nomenclature (п.9): массовый импорт номенклатуры.
     *
     * POST, а не PUT: импорт создаёт записи. Ответ — построчный отчёт, чтобы
     * файл на 400 строк можно было исправить, а не гадать, что не прошло.
     */
    @PostMapping("/import")
    public IngredientImportService.ImportOutcome importIngredients(
            @RequestBody IngredientImportRequest request) {
        return ingredientImportService.importIngredients(request);
    }

    @GetMapping
    public List<IngredientResponse> getAllIngredients() {
        return ingredientService.getAllIngredients();
    }

    @GetMapping("/paginated")
    public PageResponse<IngredientResponse> getIngredientsPaginated(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "name") String sortBy,
            @RequestParam(defaultValue = "asc") String sortDir
    ) {
        return ingredientService.getIngredientsPaginated(page, size, sortBy, sortDir);
    }

    @GetMapping("/{id}")
    public IngredientResponse getIngredient(@PathVariable Long id) {
        return ingredientService.getIngredient(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public IngredientResponse createIngredient(@Valid @RequestBody IngredientRequest request) {
        return ingredientService.createIngredient(request);
    }

    @PutMapping("/{id}")
    public IngredientResponse updateIngredient(
            @PathVariable Long id,
            @Valid @RequestBody IngredientRequest request
    ) {
        return ingredientService.updateIngredient(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteIngredient(@PathVariable Long id) {
        ingredientService.deleteIngredient(id);
    }
}

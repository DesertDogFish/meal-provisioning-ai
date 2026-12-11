package com.provision.controller;

import com.provision.dto.PageResponse;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.recipe.RecipeResponse;
import com.provision.entity.MealType;
import com.provision.entity.User;
import com.provision.entity.UserRole;
import com.provision.service.RecipeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class RecipeController {

    private final RecipeService recipeService;

    /**
     * Легаси-контракт каталога: без параметра {@code page} — полный список (как раньше),
     * его использует текущий фронт. Пагинация включается только явным {@code page}
     * (см. {@link #getRecipesPage}); {@code size} без {@code page} игнорируется.
     */
    @GetMapping(value = "/recipes", params = "!page")
    public List<RecipeResponse> getAllRecipes(
            @RequestParam(required = false) MealType mealType,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Integer cookMinutes,
            @RequestParam(required = false) String search,
            @AuthenticationPrincipal User user
    ) {
        return recipeService.getRecipesWithFilters(mealType, category, categoryId, cookMinutes,
                search, isAdmin(user));
    }

    /**
     * P2-1 (аудит 2026-12): постраничный каталог. {@code size} по умолчанию 50, cap 100.
     * Отдельный маппинг по наличию {@code page} — чтобы не менять ответ легаси-вызова
     * (массив вместо страницы) и не ломать текущий фронт.
     */
    @GetMapping(value = "/recipes", params = "page")
    public PageResponse<RecipeResponse> getRecipesPage(
            @RequestParam(required = false) MealType mealType,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Integer cookMinutes,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @AuthenticationPrincipal User user
    ) {
        return recipeService.getRecipesPage(mealType, category, categoryId, cookMinutes,
                search, page, size, isAdmin(user));
    }

    @GetMapping("/recipes/{id}")
    public RecipeResponse getRecipe(@PathVariable Long id, @AuthenticationPrincipal User user) {
        return recipeService.getRecipe(id, isAdmin(user));
    }

    @PostMapping("/admin/recipes")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    public RecipeResponse createRecipe(@Valid @RequestBody RecipeRequest request) {
        // @PreAuthorize гарантирует ADMIN; source URL в ответе виден админу
        return recipeService.createRecipe(request, true);
    }

    @PutMapping("/admin/recipes/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public RecipeResponse updateRecipe(
            @PathVariable Long id,
            @Valid @RequestBody RecipeRequest request
    ) {
        return recipeService.updateRecipe(id, request, true);
    }

    @DeleteMapping("/admin/recipes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasRole('ADMIN')")
    public void deleteRecipe(@PathVariable Long id) {
        recipeService.deleteRecipe(id);
    }

    /**
     * ADR 17 + k1735: роль управляет ТОЛЬКО полем {@code imageUrl}.
     * {@code imageAssetId}/{@code imageReady} сервис отдаёт всем ролям — по ним фронт
     * рисует картинку с публичного {@code /api/v1/media/{id}}.
     */
    private boolean isAdmin(User user) {
        return user != null && user.getRole() == UserRole.ADMIN;
    }
}

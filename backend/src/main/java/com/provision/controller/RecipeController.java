package com.provision.controller;

import com.provision.dto.PageResponse;
import com.provision.dto.recipe.RecipeCatalogQuery;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.recipe.RecipeResponse;
import com.provision.entity.MealType;
import com.provision.entity.User;
import com.provision.entity.UserRole;
import com.provision.service.RecipeFavoriteService;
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
    private final RecipeFavoriteService recipeFavoriteService;

    /**
     * Легаси-контракт каталога: без параметра {@code page} — полный список (как раньше),
     * его использует текущий фронт. Пагинация включается только явным {@code page}
     * (см. {@link #getRecipesPage}); {@code size} без {@code page} игнорируется.
     *
     * <p>k2926: {@code favorite=true} сужает выдачу до любимых ТЕКУЩЕГО пользователя;
     * поле {@code favorite} в каждой карточке говорит то же про одну строку.</p>
     */
    @GetMapping(value = "/recipes", params = "!page")
    public List<RecipeResponse> getAllRecipes(
            @RequestParam(required = false) MealType mealType,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Integer cookMinutes,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Boolean favorite,
            @AuthenticationPrincipal User user
    ) {
        return recipeService.getRecipesWithFilters(
                catalogQuery(mealType, category, categoryId, cookMinutes, search, favorite, user),
                isAdmin(user));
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
            @RequestParam(required = false) Boolean favorite,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @AuthenticationPrincipal User user
    ) {
        return recipeService.getRecipesPage(
                catalogQuery(mealType, category, categoryId, cookMinutes, search, favorite, user),
                page, size, isAdmin(user));
    }

    @GetMapping("/recipes/{id}")
    public RecipeResponse getRecipe(@PathVariable Long id, @AuthenticationPrincipal User user) {
        return recipeService.getRecipe(id, isAdmin(user), userId(user));
    }

    /**
     * k2926: поставить отметку «в любимых». Идемпотентно: повтор — тоже 204.
     * Отметка личная, поэтому прав не админа не требует; 404 — блюда нет/удалено.
     */
    @PutMapping("/recipes/{id}/favorite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void addFavorite(@PathVariable Long id, @AuthenticationPrincipal User user) {
        recipeFavoriteService.setFavorite(user.getId(), id, true);
    }

    /** k2926: снять отметку. Идемпотентно: если её не было — тоже 204. */
    @DeleteMapping("/recipes/{id}/favorite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeFavorite(@PathVariable Long id, @AuthenticationPrincipal User user) {
        recipeFavoriteService.setFavorite(user.getId(), id, false);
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

    /** k2926: фильтры каталога одним значением; null-пользователь = аноним (любимых нет). */
    private RecipeCatalogQuery catalogQuery(
            MealType mealType, String category, Long categoryId, Integer cookMinutes,
            String search, Boolean favorite, User user) {
        return new RecipeCatalogQuery(mealType, category, categoryId, cookMinutes, search,
                Boolean.TRUE.equals(favorite), userId(user));
    }

    private Long userId(User user) {
        return user != null ? user.getId() : null;
    }
}

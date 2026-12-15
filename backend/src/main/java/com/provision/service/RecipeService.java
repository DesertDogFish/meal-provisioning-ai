package com.provision.service;

import com.provision.dto.PageResponse;
import com.provision.dto.recipe.RecipeCatalogQuery;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.recipe.RecipeResponse;
import com.provision.entity.*;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeService {

    /**
     * P2-1 (аудит 2026-12): верхняя граница страницы каталога. Аудит просил cap 100 —
     * меньше, чем 200 у справочника продуктов: страница каталога тянет состав каждого
     * рецепта, JSON тяжёлый.
     */
    public static final int MAX_PAGE_SIZE = 100;

    private final RecipeRepository recipeRepository;
    private final com.provision.repository.TripRepository tripRepository;
    private final IngredientRepository ingredientRepository;
    private final TripMealRepository tripMealRepository;
    /** k698: категория блюда — сущность; строка {@code category} остаётся зеркалом. */
    private final RecipeCategoryService recipeCategoryService;
    /** ADR 17: ручной URL картинки → байты в media_assets. */
    private final RecipeImageService recipeImageService;
    /** k2926: персональные отметки «блюдо в любимых» для поля favorite в ответе. */
    private final RecipeFavoriteService recipeFavoriteService;

    @Transactional(readOnly = true)
    public List<RecipeResponse> getAllRecipes() {
        return getAllRecipes(true);
    }

    @Transactional(readOnly = true)
    public List<RecipeResponse> getAllRecipes(boolean isAdmin) {
        return recipeRepository.findAllWithIngredients().stream()
                .map(r -> toResponse(r, isAdmin, false))
                .toList();
    }

    /**
     * k2926: каталог с фильтрами, включая «только любимые». Набор любимых
     * читается ОДИН раз на запрос и раздаётся карточкам по id.
     */
    @Transactional(readOnly = true)
    public List<RecipeResponse> getRecipesWithFilters(RecipeCatalogQuery query, boolean isAdmin) {
        String category = resolveCategoryFilter(query.category(), query.categoryId());
        String search = query.search();
        java.util.Set<Long> favorites = recipeFavoriteService.favoriteRecipeIds(query.userId());
        if (query.mealType() == null && category == null && query.cookMinutes() == null
                && (search == null || search.isBlank()) && !query.favoriteOnly()) {
            return recipeRepository.findAllWithIngredients().stream()
                    .map(r -> toResponse(r, isAdmin, favorites.contains(r.getId())))
                    .toList();
        }
        return recipeRepository.findWithFilters(query.mealType(), category, query.cookMinutes(),
                com.provision.util.SearchEscape.like(search), query.favoriteOnly(), query.userId()).stream()
                .map(r -> toResponse(r, isAdmin, favorites.contains(r.getId())))
                .toList();
    }

    /**
     * P2-1 (аудит 2026-12): страница каталога рецептов.
     *
     * <p>Фильтры те же, что у {@link #getRecipesWithFilters}. {@code page} зажимается
     * до ≥ 0, {@code size} — до [1, {@value #MAX_PAGE_SIZE}] (без cap {@code ?size=1000000}
     * вытянул бы весь каталог). Запросов на страницу — 4-5 (count, id страницы, состав
     * одним batch-запросом, пачка категорий через {@code default_batch_fetch_size});
     * число не зависит от {@code size}, что и держит {@code RecipesPaginationIntegrationTest}.</p>
     */
    @Transactional(readOnly = true)
    public PageResponse<RecipeResponse> getRecipesPage(
            RecipeCatalogQuery query,
            int page,
            int size,
            boolean isAdmin
    ) {
        String category = resolveCategoryFilter(query.category(), query.categoryId());
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), MAX_PAGE_SIZE);
        String effectiveSearch = (query.search() == null || query.search().isBlank()) ? null : query.search();
        String escapedSearch = com.provision.util.SearchEscape.like(effectiveSearch);

        Page<Long> idPage = recipeRepository.findCatalogIdPage(
                query.mealType(), category, query.cookMinutes(), escapedSearch,
                query.favoriteOnly(), query.userId(), PageRequest.of(safePage, safeSize));
        List<Long> ids = idPage.getContent();
        if (ids.isEmpty()) {
            return PageResponse.of(List.of(), safePage, safeSize, idPage.getTotalElements());
        }

        Map<Long, Recipe> byId = new HashMap<>();
        for (Recipe recipe : recipeRepository.findAllWithIngredientsByIds(ids)) {
            byId.put(recipe.getId(), recipe);
        }
        java.util.Set<Long> favorites = recipeFavoriteService.favoriteRecipeIds(query.userId());
        List<RecipeResponse> content = new ArrayList<>(ids.size());
        for (Long id : ids) {
            Recipe recipe = byId.get(id);
            if (recipe != null) {
                content.add(toResponse(recipe, isAdmin, favorites.contains(id)));
            }
        }
        return PageResponse.of(content, safePage, safeSize, idPage.getTotalElements());
    }

    @Transactional(readOnly = true)
    public RecipeResponse getRecipe(Long id, boolean isAdmin, Long userId) {
        Recipe recipe = recipeRepository.findByIdWithIngredients(id);
        if (recipe == null) {
            throw new NotFoundException("Recipe not found with id: " + id);
        }
        return toResponse(recipe, isAdmin, recipeFavoriteService.favoriteRecipeIds(userId).contains(id));
    }

    /**
     * k698: фильтр каталога по категории. {@code categoryId} главнее строки; id
     * превращается в имя (фильтры ищут по легаси-колонке {@code recipes.category},
     * которую сервис держит в синхроне со связью). Неизвестный id → 404.
     */
    private String resolveCategoryFilter(String category, Long categoryId) {
        if (categoryId == null) {
            return category;
        }
        return recipeCategoryService.get(categoryId).name();
    }

    @Transactional
    public RecipeResponse createRecipe(RecipeRequest request) {
        return createRecipe(request, true);
    }

    @Transactional
    public RecipeResponse createRecipe(RecipeRequest request, boolean admin) {
        RecipeCategory category = recipeCategoryService.resolve(
                request.category(), request.categoryId());
        Recipe recipe = Recipe.builder()
                .name(request.name())
                .mealType(request.mealType())
                .category(category != null ? category.getName() : null)
                .recipeCategory(category)
                .cookMinutes(request.cookMinutes() != null ? request.cookMinutes() : 0)
                .baseServings(request.baseServings())
                .caloriesPerServing(request.caloriesPerServing())
                .description(request.description())
                .instructions(request.instructions())
                .source(RecipeSource.MANUAL)
                .ingredients(new ArrayList<>())
                .build();
        recipeImageService.applyImageUrl(recipe, request.imageUrl(), admin);

        for (RecipeRequest.RecipeIngredientItem item : request.ingredients()) {
            Ingredient ingredient = ingredientRepository.findById(item.ingredientId())
                    .orElseThrow(() -> new NotFoundException("Ingredient not found with id: " + item.ingredientId()));

            RecipeIngredient recipeIngredient = RecipeIngredient.builder()
                    .recipe(recipe)
                    .ingredient(ingredient)
                    .amount(item.amount())
                    .build();

            recipe.getIngredients().add(recipeIngredient);
        }

        recipe = recipeRepository.save(recipe);
        log.info("Created recipe: {}", recipe.getName());
        return toResponse(recipe, admin, false);
    }

    @Transactional
    public RecipeResponse updateRecipe(Long id, RecipeRequest request) {
        return updateRecipe(id, request, true);
    }

    @Transactional
    public RecipeResponse updateRecipe(Long id, RecipeRequest request, boolean admin) {
        Recipe recipe = recipeRepository.findByIdWithIngredients(id);
        if (recipe == null) {
            throw new NotFoundException("Recipe not found with id: " + id);
        }

        RecipeCategory category = recipeCategoryService.resolve(
                request.category(), request.categoryId());
        recipe.setName(request.name());
        recipe.setMealType(request.mealType());
        recipe.setCategory(category != null ? category.getName() : null);
        recipe.setRecipeCategory(category);
        recipe.setCookMinutes(request.cookMinutes() != null ? request.cookMinutes() : 0);
        recipe.setBaseServings(request.baseServings());
        recipe.setCaloriesPerServing(request.caloriesPerServing());
        if (request.complexity() != null) recipe.setComplexity(request.complexity());
        if (request.isTrip() != null) recipe.setIsTrip(request.isTrip());

        recipe.setDescription(request.description());
        recipe.setInstructions(request.instructions());
        recipeImageService.applyImageUrl(recipe, request.imageUrl(), admin);

        java.util.Map<Long, RecipeIngredient> existingByIngredient = new java.util.HashMap<>();
        for (RecipeIngredient ri : recipe.getIngredients()) {
            existingByIngredient.put(ri.getIngredient().getId(), ri);
        }
        java.util.Set<Long> keepIngredientIds = new java.util.HashSet<>();
        for (RecipeRequest.RecipeIngredientItem item : request.ingredients()) {
            Ingredient ingredient = ingredientRepository.findById(item.ingredientId())
                    .orElseThrow(() -> new NotFoundException("Ingredient not found with id: " + item.ingredientId()));

            RecipeIngredient existing = existingByIngredient.get(ingredient.getId());
            if (existing != null) {
                existing.setAmount(item.amount());
            } else {
                recipe.getIngredients().add(RecipeIngredient.builder()
                        .recipe(recipe)
                        .ingredient(ingredient)
                        .amount(item.amount())
                        .build());
            }
            keepIngredientIds.add(ingredient.getId());
        }
        recipe.getIngredients().removeIf(ri -> !keepIngredientIds.contains(ri.getIngredient().getId()));

        recipe = recipeRepository.save(recipe);
        log.info("Updated recipe: {}", recipe.getName());
        return toResponse(recipe, admin, false);
    }

    @Transactional
    public void deleteRecipe(Long id) {
        Recipe recipe = recipeRepository.findByIdWithIngredients(id);
        if (recipe == null) {
            throw new NotFoundException("Recipe not found with id: " + id);
        }

        if (tripMealRepository.existsByRecipeId(id)) {
            throw new ConflictException("Recipe is used in trip meals and cannot be deleted");
        }

        recipe.setDeletedAt(java.time.LocalDateTime.now());
        recipeRepository.save(recipe);
        log.info("Deleted recipe: {}", recipe.getName());
    }

    /**
     * V20: trip-scoped копии блюд похода (для рендера меню и клиентских расчётов
     * страниц похода: meal.recipeId указывает на копию, которой нет в глобальном
     * каталоге GET /recipes).
     */
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public java.util.List<RecipeResponse> getTripRecipes(Long tripId, Long userId) {
        tripRepository.findByIdAndUserId(tripId, userId)
                .orElseThrow(() -> new com.provision.exception.NotFoundException("Trip not found or access denied"));
        java.util.List<Long> copyIds = recipeRepository.findByTripId(tripId).stream()
                .map(Recipe::getId)
                .toList();
        if (copyIds.isEmpty()) {
            return java.util.List.of();
        }
        java.util.Set<Long> favorites = recipeFavoriteService.favoriteRecipeIds(userId);
        return recipeRepository.findAllWithIngredientsByIds(copyIds).stream()
                .map(r -> toResponse(r, false, favorites.contains(r.getId())))
                .toList();
    }

    private RecipeResponse toResponse(Recipe recipe, boolean isAdmin, boolean favorite) {
        List<RecipeResponse.RecipeIngredientResponse> ingredients = recipe.getIngredients().stream()
                .map(ri -> {
                    String unitLabel = com.provision.dto.product.ProductResponse.UNIT_LABELS
                        .getOrDefault(ri.getIngredient().getUnit(), ri.getIngredient().getUnit().name());
                    com.provision.entity.Ingredient ing = ri.getIngredient();
                    return new RecipeResponse.RecipeIngredientResponse(
                            ing.getId(),
                            ing.getName(),
                            ing.getUnit(),
                            unitLabel,
                            ri.getAmount(),
                            ing.getCategory() != null ? ing.getCategory().getName() : null,
                            ing.getPackSize(),
                            ing.getRoundToPacks(),
                            ing.getPieceWeightG(),
                            ing.getKcalPer100g()
                    );
                })
                .toList();

        com.provision.util.KcalCalculator.KcalResult kcalResult =
            com.provision.util.KcalCalculator.calculateRecipeKcal(
                recipe.getIngredients(), recipe.getBaseServings());

        RecipeCategory category = recipe.getRecipeCategory();
        String categoryName = category != null ? category.getName() : recipe.getCategory();
        return new RecipeResponse(
                recipe.getId(),
                recipe.getName(),
                recipe.getMealType(),
                categoryName,
                category != null ? category.getId() : null,
                categoryName,
                recipe.getCookMinutes(),
                recipe.getBaseServings(),
                recipe.getCaloriesPerServing(),
                kcalResult.caloriesPerServing(),
                kcalResult.missingKcalIngredients(),
                recipe.getSource(),
                recipe.getDescription(),
                recipe.getInstructions(),
                recipe.getSourceUrl(),
                recipe.getSourceName(),
                ingredients,
                recipe.getCreatedAt(),
                isAdmin ? recipe.getImageUrl() : null,
                recipe.getImageAsset() == null ? null : recipe.getImageAsset().getId(),
                recipe.getImageAsset() != null,
                recipe.getComplexity(),
                recipe.getIsTrip(),
                favorite
        );
    }
}

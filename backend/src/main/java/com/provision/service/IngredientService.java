package com.provision.service;

import com.provision.dto.PageResponse;
import com.provision.dto.ingredient.*;
import com.provision.entity.Ingredient;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import com.provision.repository.RecipeIngredientRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class IngredientService {

    private final IngredientRepository ingredientRepository;
    private final RecipeIngredientRepository recipeIngredientRepository;
    private final ProductCategoryRepository categoryRepository;
    private final IngredientCategoryService ingredientCategoryService;

    /**
     * Поля, по которым разрешено сортировать пагинацию.
     *
     * Аудит 2026-12 (P2-3): раньше `Sort.by(sortBy)` принимал любое поле и падал
     * 500 (PropertyReferenceException) на неизвестном. Allowlist превращает это
     * в явный 400 (WebExceptionsHandler маппит IllegalArgumentException).
     */
    private static final java.util.Set<String> SORTABLE_FIELDS = java.util.Set.of(
            "id", "code", "name", "unit", "category", "kcalPer100g",
            "pieceWeightG", "packSize", "createdAt", "updatedAt");

    @Transactional(readOnly = true)
    public List<IngredientResponse> getAllIngredients() {
        List<Ingredient> ingredients = ingredientRepository.findAllOrderByname();
        Map<Long, IngredientCategoryService.Categories> byIngredient =
                ingredientCategoryService.byIngredientIds(ingredients.stream().map(Ingredient::getId).toList());
        return ingredients.stream()
                .map(ingredient -> toResponse(ingredient, categoryOf(byIngredient, ingredient.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public PageResponse<IngredientResponse> getIngredientsPaginated(int page, int size, String sortBy, String sortDir) {
        // P2-3: page/size приходят от клиента — зажимаем как в ProductService:92-93.
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 200);
        if (sortBy == null || !SORTABLE_FIELDS.contains(sortBy)) {
            throw new IllegalArgumentException("Unsupported sort field: " + sortBy);
        }
        Sort sort = "desc".equalsIgnoreCase(sortDir)
            ? Sort.by(sortBy).descending()
            : Sort.by(sortBy).ascending();
        Pageable pageable = PageRequest.of(safePage, safeSize, sort);
        
        Page<Ingredient> ingredientPage = ingredientRepository.findAll(pageable);
        List<Ingredient> ingredients = ingredientPage.getContent();
        Map<Long, IngredientCategoryService.Categories> byIngredient =
                ingredientCategoryService.byIngredientIds(ingredients.stream().map(Ingredient::getId).toList());
        List<IngredientResponse> content = ingredients.stream()
                .map(ingredient -> toResponse(ingredient, categoryOf(byIngredient, ingredient.getId())))
                .toList();
        
        return PageResponse.of(
            content,
            safePage,
            safeSize,
            ingredientPage.getTotalElements()
        );
    }

    @Transactional(readOnly = true)
    public IngredientResponse getIngredient(Long id) {
        Ingredient ingredient = ingredientRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Ingredient not found with id: " + id));
        return toResponse(ingredient);
    }

    @Transactional
    public IngredientResponse createIngredient(IngredientRequest request) {
        if (ingredientRepository.existsByName(request.name())) {
            throw new ConflictException("Ingredient with name already exists: " + request.name());
        }

        if (request.code() != null && ingredientRepository.existsByCode(request.code())) {
            throw new ConflictException("Ingredient with code already exists: " + request.code());
        }

        // Для deprecated API используем категорию "Прочее" по умолчанию
        var defaultCategory = categoryRepository.findByName("Прочее")
                .orElseThrow(() -> new NotFoundException("Default category not found"));
        
        String nameNorm = request.name().toLowerCase()
                .replace('ё', 'е')
                .replaceAll("\\s+", " ")
                .trim();
        
        Ingredient ingredient = Ingredient.builder()
                .code(request.code())
                .name(request.name())
                .nameNorm(nameNorm)
                .unit(request.unit())
                .category(defaultCategory)
                .kcalPer100g(request.kcalPer100g())
                .pieceWeightG(request.pieceWeightG())
                .packSize(request.packSize())
                .roundToPacks(request.roundToPacks() != null ? request.roundToPacks() : false)
                .build();

        ingredient = ingredientRepository.save(ingredient);
        ingredientCategoryService.setPrimaryCategory(ingredient.getId(), defaultCategory);
        log.info("Created ingredient: {}", ingredient.getName());
        return toResponse(ingredient);
    }

    @Transactional
    public IngredientResponse updateIngredient(Long id, IngredientRequest request) {
        Ingredient ingredient = ingredientRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Ingredient not found with id: " + id));


        // Проверка использования в рецептах: один запрос по recipe_ingredients
        // вместо findAll() + ленивого обхода каждого рецепта (N+1).
        List<Long> recipeIds = recipeIngredientRepository.findRecipeIdsByIngredientId(id);

        if (!recipeIds.isEmpty()) {
            throw new ConflictException(
                    "Ingredient is used in " + recipeIds.size() + " recipe(s) and cannot be modified"
            );
        }

        String nameNorm = request.name().toLowerCase()
                .replace('ё', 'е')
                .replaceAll("\\s+", " ")
                .trim();
        
        ingredient.setName(request.name());
        ingredient.setNameNorm(nameNorm);
        ingredient.setUnit(request.unit());
        // Категория не меняется в deprecated API
        ingredient.setKcalPer100g(request.kcalPer100g());
        ingredient.setPieceWeightG(request.pieceWeightG());
        // Fix-4: фасовка обновляется вместе с остальными полями
        if (request.packSize() != null) {
            ingredient.setPackSize(request.packSize());
        }
        if (request.roundToPacks() != null) {
            ingredient.setRoundToPacks(request.roundToPacks());
        }

        ingredient = ingredientRepository.save(ingredient);
        ingredientCategoryService.setPrimaryCategory(ingredient.getId(), ingredient.getCategory());
        log.info("Updated ingredient: {}", ingredient.getName());
        return toResponse(ingredient);
    }

    @Transactional
    public void deleteIngredient(Long id) {
        Ingredient ingredient = ingredientRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Ingredient not found with id: " + id));

        // Проверка использования в рецептах: один запрос по recipe_ingredients
        // вместо findAll() + ленивого обхода каждого рецепта (N+1).
        List<Long> recipeIds = recipeIngredientRepository.findRecipeIdsByIngredientId(id);

        if (!recipeIds.isEmpty()) {
            throw new ConflictException(
                    "Ingredient is used in " + recipeIds.size() + " recipe(s) and cannot be deleted"
            );
        }

        // A1: soft-delete (tombstone для offline-клиентов), не физическое удаление.
        ingredient.setDeletedAt(java.time.LocalDateTime.now());
        ingredientRepository.save(ingredient);
        log.info("Deleted ingredient: {}", ingredient.getName());
    }

    private IngredientResponse toResponse(Ingredient ingredient) {
        return toResponse(ingredient, ingredientCategoryService.byIngredientId(ingredient.getId()));
    }

    private IngredientResponse toResponse(Ingredient ingredient,
                                          IngredientCategoryService.Categories categories) {
        String unitLabel = com.provision.dto.product.ProductResponse.UNIT_LABELS
            .getOrDefault(ingredient.getUnit(), ingredient.getUnit().name());
        return new IngredientResponse(
                ingredient.getId(),
                ingredient.getCode(),
                ingredient.getName(),
                ingredient.getUnit(),
                unitLabel,
                ingredient.getCategory().getName(),
                ingredient.getKcalPer100g(),
                ingredient.getPieceWeightG(),
                ingredient.getCreatedAt(),
                categories.all().stream().map(category -> category.getName()).toList(),
                categories.primaryId()
        );
    }

    private static IngredientCategoryService.Categories categoryOf(
            Map<Long, IngredientCategoryService.Categories> byIngredient, Long ingredientId) {
        return byIngredient.getOrDefault(ingredientId, IngredientCategoryService.Categories.EMPTY);
    }
}

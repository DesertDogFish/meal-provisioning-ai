package com.provision.service;

import com.provision.entity.IngredientCategory;
import com.provision.entity.IngredientCategoryId;
import com.provision.entity.ProductCategory;
import com.provision.repository.IngredientCategoryRepository;
import com.provision.repository.ProductCategoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Категории продукта через связку {@code ingredient_categories} (V43).
 *
 * <p>Единственное место, где читается и меняется множественная категоризация:
 * старый {@code ingredients.category_id} остаётся для обратной совместимости, но
 * главная категория должна совпадать с ним, пока он не удалён финальной миграцией.</p>
 */
@Service
@RequiredArgsConstructor
public class IngredientCategoryService {

    private final IngredientCategoryRepository linkRepository;
    private final ProductCategoryRepository categoryRepository;

    /**
     * Категории одного продукта.
     *
     * @param all       все категории продукта, в порядке {@code sort_order}
     * @param primaryId главная категория (одна; {@code null} только у битой строки)
     */
    public record Categories(List<ProductCategory> all, Long primaryId) {
        public static final Categories EMPTY = new Categories(List.of(), null);
    }

    /** Пакетное чтение для страницы списка: один запрос на связки + один на категории. */
    @Transactional(readOnly = true)
    public Map<Long, Categories> byIngredientIds(Collection<Long> ingredientIds) {
        if (ingredientIds == null || ingredientIds.isEmpty()) {
            return Map.of();
        }
        List<IngredientCategory> links = linkRepository.findByIdIngredientIdIn(ingredientIds);
        Map<Long, ProductCategory> categoriesById = loadCategories(links);
        Map<Long, List<IngredientCategory>> byIngredient = links.stream()
                .collect(Collectors.groupingBy(link -> link.getId().getIngredientId()));

        Map<Long, Categories> result = new HashMap<>();
        byIngredient.forEach((ingredientId, rows) -> result.put(ingredientId, toCategories(rows, categoriesById)));
        return result;
    }

    @Transactional(readOnly = true)
    public Categories byIngredientId(Long ingredientId) {
        return byIngredientIds(List.of(ingredientId)).getOrDefault(ingredientId, Categories.EMPTY);
    }

    /**
     * Сделать категорию главной, не теряя второстепенных.
     *
     * <p>Идемпотентно: повторный вызов с той же категорией ничего не пишет. Если продукт
     * ещё не имеет связок (создан до V43 или импортом в обход), создаётся первая.</p>
     */
    @Transactional
    public void setPrimaryCategory(Long ingredientId, ProductCategory category) {
        if (ingredientId == null || category == null) {
            return;
        }
        List<IngredientCategory> links = linkRepository.findByIdIngredientId(ingredientId);
        boolean alreadyPrimary = links.stream()
                .anyMatch(link -> link.isPrimary() && link.getId().getCategoryId().equals(category.getId()));
        if (alreadyPrimary) {
            return;
        }
        links.stream()
                .filter(IngredientCategory::isPrimary)
                .forEach(link -> {
                    link.setPrimary(false);
                    linkRepository.save(link);
                });

        IngredientCategoryId id = new IngredientCategoryId(ingredientId, category.getId());
        IngredientCategory link = linkRepository.findById(id)
                .orElseGet(() -> new IngredientCategory(id, false));
        link.setPrimary(true);
        linkRepository.save(link);
    }

    private Map<Long, ProductCategory> loadCategories(List<IngredientCategory> links) {
        List<Long> categoryIds = links.stream()
                .map(link -> link.getId().getCategoryId())
                .distinct()
                .toList();
        Map<Long, ProductCategory> result = new HashMap<>();
        categoryRepository.findAllById(categoryIds).forEach(category -> result.put(category.getId(), category));
        return result;
    }

    private Categories toCategories(List<IngredientCategory> links,
                                    Map<Long, ProductCategory> categoriesById) {
        List<ProductCategory> all = links.stream()
                .map(link -> categoriesById.get(link.getId().getCategoryId()))
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(ProductCategory::getSortOrder)
                        .thenComparing(ProductCategory::getName))
                .toList();
        Long primaryId = links.stream()
                .filter(IngredientCategory::isPrimary)
                .map(link -> link.getId().getCategoryId())
                .findFirst()
                .orElse(null);
        return new Categories(all, primaryId);
    }
}

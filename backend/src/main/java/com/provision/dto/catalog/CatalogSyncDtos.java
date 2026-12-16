package com.provision.dto.catalog;

import java.time.LocalDateTime;

/** Контракты дельта-синхронизации каталога: клиент запрашивает изменения после версии X. */
public final class CatalogSyncDtos {

    private CatalogSyncDtos() {}

    /** Версия каталога — максимальный updated_at рецептов и продуктов; null — каталог пуст. */
    public record CatalogVersion(
            /** ISO-время; null — каталог пуст. */
            String version,
            String updatedAt,
            int recipesCount,
            int ingredientsCount
    ) {}

    /** Изменённая или удалённая запись. */
    public record ChangedRecipe(
            Long id,
            String name,
            String mealType,
            String category,
            Integer baseServings,
            Integer cookMinutes,
            String instructions,
            String description,
            String source,
            String sourceUrl,
            String sourceName,
            String updatedAt,
            /** null — запись жива; строка — время удаления. */
            String deletedAt,
            /**
             * Состав. Пустой у удалённых: клиенту нужно знать только, что убрать.
             */
            java.util.List<IngredientRef> ingredients
    ) {}

    public record IngredientRef(Long ingredientId, java.math.BigDecimal amount) {}

    public record ChangedIngredient(
            Long id,
            String name,
            String nameNorm,
            String unit,
            String category,
            java.math.BigDecimal kcalPer100g,
            java.math.BigDecimal pieceWeightG,
            java.math.BigDecimal packSize,
            Boolean roundToPacks,
            String updatedAt,
            String deletedAt
    ) {}

    /**
     * Ответ дельты.
     *
     * @param since версия, с которой клиент просил
     * @param version новая версия (применить после записи на клиенте)
     * @param full полный каталог: клиент очищает кэш перед записью
     */
    public record CatalogChanges(
            String since,
            String version,
            boolean full,
            java.util.List<ChangedRecipe> recipes,
            java.util.List<ChangedIngredient> ingredients,
            LocalDateTime generatedAt
    ) {}
}

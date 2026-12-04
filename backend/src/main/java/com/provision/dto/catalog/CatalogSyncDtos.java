package com.provision.dto.catalog;

import java.time.LocalDateTime;

/**
 * Задача offline-first-mobile, подзадача 2: контракты дельта-синхронизации.
 *
 * Идея проста и намеренно НЕ гибка: клиент спрашивает «что изменилось после
 * версии X» и получает ровно то, что нужно применить. Никаких «полных слепков
 * на каждый синк» — на мобильном трафике это недопустимо.
 */
public final class CatalogSyncDtos {

    private CatalogSyncDtos() {}

    /**
     * Текущая версия каталога.
     *
     * Версия — это максимальный `updated_at` по рецептам и продуктам. Она не
     * читает сами записи, поэтому запрос лёгкий: клиент на каждом старте делает
     * только его и, если версия не изменилась, больше ничего не качает.
     */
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
     * @param since версия, с которой клиент просил; возвращается для проверки
     * @param version новая версия (применить после записи на клиенте)
     * @param full true — прислан полный каталог (клиент просил с нуля или версии
     *             несовместимы); клиент в этом случае очищает кэш перед записью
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

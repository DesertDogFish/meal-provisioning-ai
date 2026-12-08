package com.provision.integration.importer;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * Нормализованный рецепт от любого импортёра (recipe-import-sources п.3).
 *
 * Единая форма для всех источников: JSON-LD со страницы, CSV, внешний API.
 * Всё, что не удалось разобрать, попадает в {@code warnings}, а НЕ теряется:
 * админ должен видеть, что именно не поняли, а не гадать по пустым полям.
 *
 * Ингредиенты сознательно оставлены СТРОКАМИ: маппинг на Ingredient.id — это
 * отдельный шаг (экран «Разобрать»), и делать его внутри скачивания нельзя —
 * иначе повторная разборка после починки матчера потребует перекачки страницы.
 */
public record ImportedRecipe(
        /** Название блюда. */
        String name,
        /** Строки состава как пришли от источника: «3/4 стакана сахара». */
        List<String> ingredientLines,
        /** Шаги рецепта одним текстом (порядок сохранён). */
        String steps,
        /** ISO-8601 → минуты; null, если источник не указал. */
        Integer cookMinutes,
        /** recipeYield → число порций; null, если не поняли. */
        Integer baseServings,
        /** Категория/тип блюда от источника (свободный текст). */
        String category,
        /** Адрес оригинала — обязателен для атрибуции. */
        String sourceUrl,
        /** Идентификатор импортёра: jsonld:eda.ru, csv, themealdb. */
        String sourceId,
        /** Человеческое имя источника для карточки. */
        String sourceName,
        /** Исходный JSON-LD целиком — для перепарсинга без повторной скачки. */
        Map<String, Object> rawPayload,
        /** Что не удалось разобрать. Пустой список — не ошибка. */
        List<String> warnings,
        /**
         * k694: картинка блюда из разметки (schema.org image). null — источника без
         * картинки; это нормально, а не ошибка импорта.
         */
        String imageUrl
) {
    /** Совместимость: прежняя форма без картинки (k694 добавил поле в конец). */
    public ImportedRecipe(
            String name, List<String> ingredientLines, String steps, Integer cookMinutes,
            Integer baseServings, String category, String sourceUrl, String sourceId,
            String sourceName, Map<String, Object> rawPayload, List<String> warnings) {
        this(name, ingredientLines, steps, cookMinutes, baseServings, category, sourceUrl,
                sourceId, sourceName, rawPayload, warnings, null);
    }
    /** Удобный конструктор для источников без сырого payload (CSV). */
    public static ImportedRecipe of(String name, List<String> ingredients, String steps,
                                    String sourceUrl, String sourceId, String sourceName,
                                    List<String> warnings) {
        return new ImportedRecipe(name, ingredients, steps, null, null, null,
                sourceUrl, sourceId, sourceName, Map.of(), warnings, null);
    }

    /** Есть ли хоть что-то, из чего можно собрать рецепт. */
    public boolean isUsable() {
        return name != null && !name.isBlank() && ingredientLines != null && !ingredientLines.isEmpty();
    }

    /** Для отладки и логов. */
    public String summary() {
        int count = ingredientLines == null ? 0 : ingredientLines.size();
        return String.format("%s (%d ингр., %s)", name, count, sourceName);
    }
}

package com.provision.entity;

/**
 * Источник рецепта/цены.
 *
 * <p>Значение {@code OFF} (Open Food Facts) удалено вместе с провайдером: импорт из OFF
 * больше не поддерживается, legacy-строки переведены в {@code MANUAL}.</p>
 */
public enum RecipeSource {
    MANUAL,
    /** Росстат (ЕМИСС) — код провайдера "ROSSTAT", см. RosstatEmisProvider.code(). */
    ROSSTAT,
    API,
    AI,
    /**
     * Импорт со страницы/файла (recipe-import-sources). Отдельно от API:
     * «скачано из интернета со страницы» и «пришло из программного интерфейса»
     * — разные риски (вёрстка меняется, API стабильнее), и путать их в отчётах нельзя.
     */
    IMPORT
}

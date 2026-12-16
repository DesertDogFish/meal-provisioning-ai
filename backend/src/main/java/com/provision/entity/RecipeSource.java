package com.provision.entity;

/** Источник рецепта или цены. */
public enum RecipeSource {
    MANUAL,
    /** Росстат (ЕМИСС) — код провайдера "ROSSTAT", см. RosstatEmisProvider.code(). */
    ROSSTAT,
    API,
    AI,
    /** Импорт со страницы/файла; отдельно от API — разные риски и атрибуция. */
    IMPORT
}

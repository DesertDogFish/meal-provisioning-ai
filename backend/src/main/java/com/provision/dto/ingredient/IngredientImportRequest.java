package com.provision.dto.ingredient;

import java.math.BigDecimal;
import java.util.List;

/** Массовый импорт номенклатуры: сервер заново валидирует список и возвращает построчный результат. */
public record IngredientImportRequest(
        List<IngredientImportRow> rows,
        /** Обновлять существующий продукт (name_norm, unit); по умолчанию false — импорт не перезаписывает каталог. */
        Boolean updateExisting
) {
    public record IngredientImportRow(
            String name,
            String unit,
            String category,
            BigDecimal kcalPer100g,
            BigDecimal pieceWeightG,
            BigDecimal packSize
    ) {}
}

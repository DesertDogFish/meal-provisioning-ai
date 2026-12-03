package com.provision.dto.ingredient;

import java.math.BigDecimal;
import java.util.List;

/**
 * Задача product-nomenclature, подзадача 9: массовый импорт номенклатуры.
 *
 * Импорт принимает уже провалидированный клиентом список, но сервер проверяет
 * всё заново — предпросмотр в UI не защита от битого файла.
 *
 * Ответ возвращает построчный результат: массовый импорт без детального отчёта
 * невозможно исправлять (непонятно, какие именно строки не прошли и почему).
 */
public record IngredientImportRequest(
        List<IngredientImportRow> rows,
        /**
         * Обновлять продукт, если пара (name_norm, unit) уже существует.
         * По умолчанию false: импорт не должен молча перезаписывать каталог.
         */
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

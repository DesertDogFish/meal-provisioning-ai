package com.provision.service.importcsv;

import com.provision.dto.recipe.RecipeRequest;
import com.provision.service.RecipeService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Задача recipe-import-sources, подзадача 7: импорт рецептов из CSV.
 *
 * Зачем этот путь вообще нужен: автоматический импорт с чужих сайтов зависит от
 * чужого HTML, капчи и структуры разметки — он ломается молча. CSV-путь зависит
 * только от файла, который владелец готовит сам, и его можно перепроверить глазами
 * до загрузки. Это самый предсказуемый способ наполнить каталог.
 *
 * <p>R8 (декомпозиция 08.12.2026): разбор строки (состав → продукты, единицы, тип
 * приёма) вынесен в {@link RecipeCsvRowMapper}; здесь — оркестрация файла и
 * построчная отчётность. Поведение и публичный API (records, {@code importRows})
 * не изменились.</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeCsvImportService {

    private final RecipeCsvRowMapper rowMapper;
    private final RecipeService recipeService;

    /** Результат импорта файла. */
    public record ImportResult(
            int created,
            int failed,
            List<RowResult> rows
    ) {}

    public record RowResult(
            int lineNumber,
            String name,
            /** created | failed */
            String status,
            List<String> warnings,
            String message
    ) {}

    /** Одна строка файла: состав и шаги разделены «;» внутри ячейки. */
    public record Row(
            String name,
            String mealType,
            String category,
            Integer cookMinutes,
            Integer baseServings,
            String ingredients,
            String steps
    ) {}

    /**
     * Импортировать строки.
     *
     * @param rows         уже разобранные строки файла
     * @param createMissing создавать отсутствующие продукты — по умолчанию НЕТ:
     *                      молчаливое размножение справочника при импорте рецептов
     *                      опаснее, чем пропуск ингредиента с предупреждением.
     */
    public ImportResult importRows(List<Row> rows, boolean createMissing) {
        int created = 0;
        int failed = 0;
        List<RowResult> results = new ArrayList<>();

        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            int line = i + 2; // строка 1 — заголовок
            List<String> warnings = new ArrayList<>();

            try {
                RecipeRequest request = rowMapper.toRecipeRequest(row, warnings);
                if (request == null) {
                    failed++;
                    results.add(new RowResult(line, RecipeCsvRowMapper.safe(row.name()), "failed", warnings,
                            "Не удалось разобрать строку"));
                    continue;
                }
                recipeService.createRecipe(request);
                created++;
                results.add(new RowResult(line, request.name(), "created", warnings, "Создан"));
            } catch (Exception e) {
                failed++;
                results.add(new RowResult(line, RecipeCsvRowMapper.safe(row.name()), "failed", warnings,
                        e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
            }
        }

        log.info("Импорт рецептов из CSV: создано {}, ошибок {}", created, failed);
        return new ImportResult(created, failed, results);
    }
}

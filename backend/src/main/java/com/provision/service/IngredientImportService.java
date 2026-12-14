package com.provision.service;

import com.provision.dto.ingredient.IngredientImportRequest;
import com.provision.entity.Ingredient;
import com.provision.entity.ProductCategory;
import com.provision.entity.UnitOfMeasure;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Задача product-nomenclature, подзадача 9: массовое заведение номенклатуры.
 *
 * Заводить 400 позиций руками нереально, поэтому импорт — рабочий инструмент, а не
 * роскошь. Главные свойства, без которых он бесполезен:
 * <ul>
 *   <li><b>Построчный отчёт.</b> Пользователь должен видеть, какая именно строка
 *       не прошла и почему — иначе файл на 400 строк невозможно исправить.</li>
 *   <li><b>Идемпотентность по паре (name_norm, unit).</b> Уникальный индекс
 *       {@code uniq_product_identity} уже есть; повторный импорт того же файла не
 *       должен падать с 500 и не должен плодить дубли-близнецы.</li>
 *   <li><b>Никакой молчаливой перезаписи.</b> Существующий продукт обновляется только
 *       при явном {@code updateExisting = true}.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IngredientImportService {

    private final IngredientRepository ingredientRepository;
    private final ProductCategoryRepository categoryRepository;
    private final IngredientCategoryService ingredientCategoryService;

    /** Результат импорта: что создано, обновлено, пропущено и почему. */
    public record ImportOutcome(
            int created,
            int updated,
            int skipped,
            int failed,
            List<RowResult> rows
    ) {}

    public record RowResult(
            int lineNumber,
            String name,
            /** created | updated | skipped | failed */
            String status,
            String message
    ) {}

    @Transactional
    public ImportOutcome importIngredients(IngredientImportRequest request) {
        if (request == null || request.rows() == null || request.rows().isEmpty()) {
            throw new com.provision.exception.NotFoundException("No rows to import");
        }
        boolean updateExisting = Boolean.TRUE.equals(request.updateExisting());

        int created = 0, updated = 0, skipped = 0, failed = 0;
        List<RowResult> results = new ArrayList<>();

        for (int i = 0; i < request.rows().size(); i++) {
            IngredientImportRequest.IngredientImportRow row = request.rows().get(i);
            int line = i + 2; // строка 1 — заголовок
            String name = row.name() == null ? "" : row.name().trim();

            // --- валидация строки (сервер проверяет заново, не доверяя клиенту) ---
            String problem = validateRow(row, name);
            if (problem != null) {
                failed++;
                results.add(new RowResult(line, name, "failed", problem));
                continue;
            }

            UnitOfMeasure unit = UnitOfMeasure.valueOf(row.unit().trim().toUpperCase());
            String nameNorm = normalizeName(name);

            Ingredient existing = ingredientRepository
                    .findByNameNormAndUnit(nameNorm, unit)
                    .orElse(null);

            if (existing != null) {
                if (!updateExisting) {
                    skipped++;
                    results.add(new RowResult(line, name, "skipped",
                            "Уже есть продукт с таким названием и единицей"));
                    continue;
                }
                applyRow(existing, row, name, nameNorm);
                ingredientRepository.save(existing);
                ingredientCategoryService.setPrimaryCategory(existing.getId(), existing.getCategory());
                updated++;
                results.add(new RowResult(line, name, "updated", "Обновлён"));
                continue;
            }

            Ingredient ingredient = Ingredient.builder()
                    .name(name)
                    .nameNorm(nameNorm)
                    .build();
            applyRow(ingredient, row, name, nameNorm);
            ingredientRepository.save(ingredient);
            ingredientCategoryService.setPrimaryCategory(ingredient.getId(), ingredient.getCategory());
            created++;
            results.add(new RowResult(line, name, "created", "Создан"));
        }

        log.info("Импорт номенклатуры: создано {}, обновлено {}, пропущено {}, ошибок {}",
                created, updated, skipped, failed);
        return new ImportOutcome(created, updated, skipped, failed, results);
    }

    /** Пустая строка проблемы ⇒ строка валидна. */
    private String validateRow(IngredientImportRequest.IngredientImportRow row, String name) {
        if (name.isEmpty()) return "Название пустое";
        if (name.length() > 255) return "Название длиннее 255 символов";
        if (row.unit() == null || row.unit().isBlank()) return "Не указана единица измерения";
        UnitOfMeasure unit;
        try {
            unit = UnitOfMeasure.valueOf(row.unit().trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return "Единица должна быть одна из KG, L, PCS, PACK";
        }
        // То же правило, что в контракте (product-nomenclature п.1): без веса штуки
        // конвертация в граммы ломается молча.
        if ((unit == UnitOfMeasure.PCS || unit == UnitOfMeasure.PACK)
                && (row.pieceWeightG() == null || row.pieceWeightG().signum() <= 0)) {
            return "Для " + unit + " нужен вес штуки больше нуля";
        }
        if (row.kcalPer100g() != null
                && (row.kcalPer100g().signum() < 0 || row.kcalPer100g().compareTo(BigDecimal.valueOf(900)) > 0)) {
            return "Калорийность вне разумного диапазона 0–900";
        }
        if (row.packSize() != null && row.packSize().signum() <= 0) {
            return "Фасовка должна быть положительным числом";
        }
        return null;
    }

    private void applyRow(Ingredient target,
                          IngredientImportRequest.IngredientImportRow row,
                          String name, String nameNorm) {
        target.setName(name);
        target.setNameNorm(nameNorm);
        target.setUnit(UnitOfMeasure.valueOf(row.unit().trim().toUpperCase()));
        target.setKcalPer100g(row.kcalPer100g());
        target.setPieceWeightG(row.pieceWeightG());
        target.setPackSize(row.packSize());
        if (row.category() != null && !row.category().isBlank()) {
            ProductCategory category = categoryRepository.findByName(row.category().trim())
                    .orElseGet(() -> categoryRepository.findByName("Прочее")
                            .orElseThrow(() -> new com.provision.exception.NotFoundException(
                                    "Default category not found")));
            target.setCategory(category);
        }
    }

    /** Та же нормализация, что в IngredientService (иначе не сработает уникальный индекс). */
    private String normalizeName(String name) {
        return name.toLowerCase()
                .replace('ё', 'е')
                .replaceAll("\\s+", " ")
                .trim();
    }
}

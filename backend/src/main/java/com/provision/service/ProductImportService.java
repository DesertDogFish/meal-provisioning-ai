package com.provision.service;

import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.ProductCategory;
import com.provision.entity.UnitOfMeasure;
import com.provision.exception.NotFoundException;
import com.provision.exception.ValidationException;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import com.provision.util.CsvParser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * k708: импорт номенклатуры файлом (CSV) + тот же файл как контракт автоматизации.
 *
 * <p>Формат — UTF-8 (BOM допускается), разделитель «;» (Excel по-русски), колонки
 * {@code name;category;unit;price;pieceWeightG;emis_code}. Первая ячейка шапки — маркер
 * версии {@code #template-version:N} (сейчас N={@value #TEMPLATE_VERSION}); файл без маркера
 * или с другой версией отвергается целиком. Разбор — общий {@link CsvParser} (тем же
 * читается импорт рецептов, на него маркер не влияет).</p>
 *
 * <p>Идемпотентность: ключ — пара (нормализованное имя, единица) — тот же уникальный
 * индекс {@code uniq_product_identity}, что у ручного ввода. Повторный импорт того же
 * файла обновляет строки, а не плодит дубли. Ошибки валидации построчные: валидные
 * строки применяются, битые уходят в {@code errors[{row, field, message}]}.</p>
 *
 * <p>Чего в шаблоне нет и почему: {@code barcode}/{@code external_id} из черновика задачи
 * требуют новых полей схемы (миграция) — в этом срезе не реализованы; вместо них
 * {@code emis_code} (привязка к справочнику ЕМИСС) и {@code pieceWeightG} (обязателен для
 * «шт»/«уп», иначе не считается калорийность).</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ProductImportService {

    /** Ручной импорт небольшой: 5 МБ — это десятки тысяч строк, больше не нужно. */
    public static final long MAX_FILE_BYTES = 5L * 1024 * 1024;
    /** Предохранитель от «файла на миллион строк» в одной транзакции. */
    public static final int MAX_ROWS = 5000;

    public static final String TEMPLATE_FILENAME = "products-import-template.csv";
    /** Единственный источник истины для версии контракта: шапка шаблона и проверка импорта. */
    public static final String TEMPLATE_VERSION = "1";
    /** Маркер — первая ячейка шапки: отдельная строка сломала бы разбор разделителя. */
    public static final String VERSION_MARKER = "#template-version:" + TEMPLATE_VERSION;
    static final List<String> TEMPLATE_HEADER =
            List.of(VERSION_MARKER, "name", "category", "unit", "price", "pieceWeightG", "emis_code");
    static final List<List<String>> TEMPLATE_EXAMPLES = List.of(
            List.of("Крупа гречневая", "Крупы", "кг", "92", "", ""),
            List.of("Молоко 3,2%", "Молочное", "л", "89,90", "", ""),
            List.of("Батон нарезной", "Хлеб", "шт", "35", "400", "")
    );

    private final IngredientRepository ingredientRepository;
    private final IngredientPriceRepository priceRepository;
    private final ProductCategoryRepository categoryRepository;
    private final EmisCatalogService emisCatalogService;

    /** Отчёт импорта: сводка + построчные проблемы. */
    public record ImportReport(
            int totalRows,
            int created,
            int updated,
            int skipped,
            List<RowIssue> errors,
            List<RowIssue> warnings
    ) {}

    /** {@code row} — номер строки в файле (1 — заголовок), {@code field} — колонка. */
    public record RowIssue(int row, String field, String message) {}

    /** Строка файла после разбора (до валидации). */
    private record ParsedRow(
            int row,
            String name,
            String category,
            UnitOfMeasure unit,
            BigDecimal price,
            BigDecimal pieceWeightG,
            String emisCode
    ) {}

    /** Шаблон для скачивания: BOM + заголовок + примеры (CRLF — дружелюбно к Excel). */
    public String templateCsv() {
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append(String.join(";", TEMPLATE_HEADER)).append("\r\n");
        for (List<String> example : TEMPLATE_EXAMPLES) {
            // Маркер первой ячейкой и в примерах: так все строки шаблона одной ширины,
            // а индексы колонок совпадают с шапкой при импорте.
            sb.append(VERSION_MARKER).append(';').append(String.join(";", example)).append("\r\n");
        }
        return sb.toString();
    }

    /**
     * Версия шаблона — первая ячейка шапки. Без маркера или с чужим значением файл не
     * является контрактом automation-а: падаем целиком, до построчной валидации, чтобы
     * не применять строки чужого формата. Маркер читается только здесь, CsvParser не меняется.
     */
    private static void validateTemplateVersion(List<String> header) {
        String first = trim(CsvParser.cell(header, 0));
        String expected = "#template-version:" + TEMPLATE_VERSION;
        if (first.isEmpty()) {
            throw new ValidationException("VALIDATION_ERROR: в файле не указана версия шаблона — "
                    + "ожидалась первая ячейка шапки «" + expected
                    + "». Скачайте актуальный шаблон через GET /admin/products/import-template");
        }
        if (!first.startsWith("#template-version:")) {
            throw new ValidationException("VALIDATION_ERROR: в файле не указана версия шаблона — "
                    + "ожидалась первая ячейка шапки «" + expected + "», найдено «" + first
                    + "». Скачайте актуальный шаблон через GET /admin/products/import-template");
        }
        String actual = first.substring("#template-version:".length()).trim();
        if (!TEMPLATE_VERSION.equals(actual)) {
            throw new ValidationException("VALIDATION_ERROR: версия шаблона не подходит — "
                    + "ожидалась «" + expected + "» (версия " + TEMPLATE_VERSION
                    + "), в файле «" + first + "» (версия " + actual
                    + "). Скачайте актуальный шаблон через GET /admin/products/import-template");
        }
    }

    /** Убрать ведущую ячейку-маркер, если она есть (в шапке и в строках шаблона). */
    private static List<String> withoutVersionMarker(List<String> cells) {
        if (!cells.isEmpty() && trim(cells.get(0)).startsWith("#template-version:")) {
            return cells.subList(1, cells.size());
        }
        return cells;
    }

    /**
     * Импорт CSV-текста. Транзакция одна на файл; построчные ошибки валидации не
     * прерывают импорт (валидные строки применяются). Файл целиком пустой, без маркера
     * версии или без обязательных колонок — 400.
     */
    @Transactional
    public ImportReport importCsv(String text) {
        if (text == null || text.isBlank()) {
            throw new ValidationException("VALIDATION_ERROR: файл пуст");
        }
        List<List<String>> table = CsvParser.split(text);
        if (table.isEmpty()) {
            throw new ValidationException("VALIDATION_ERROR: файл пуст");
        }

        List<String> header = table.get(0);
        validateTemplateVersion(header);
        // Маркер в шапке — не колонка данных: убираем его, чтобы индексы колонок
        // совпадали и с файлами без маркера в строках, и с примерами шаблона.
        header = withoutVersionMarker(header);

        int iName = CsvParser.column(header, "name");
        int iUnit = CsvParser.column(header, "unit");
        int iCategory = CsvParser.column(header, "category");
        int iPrice = CsvParser.column(header, "price");
        int iPiece = CsvParser.column(header, "pieceWeightG", "piece_weight_g");
        int iEmis = CsvParser.column(header, "emis_code", "emisCode");
        if (iName < 0 || iUnit < 0) {
            throw new ValidationException("VALIDATION_ERROR: в шапке нет обязательных колонок "
                    + "name и unit");
        }

        Map<String, ProductCategory> categories = categoryByName();
        ProductCategory fallback = categories.get("прочее");
        List<RowIssue> errors = new ArrayList<>();
        List<RowIssue> warnings = new ArrayList<>();
        int created = 0;
        int updated = 0;
        int skipped = 0;
        int dataRows = 0;

        for (int r = 1; r < table.size(); r++) {
            List<String> raw = withoutVersionMarker(table.get(r));
            int line = r + 1;
            if (raw.stream().allMatch(c -> c == null || c.isBlank())) {
                skipped++; // хвостовые пустые строки Excel — не ошибка
                continue;
            }
            dataRows++;
            if (dataRows > MAX_ROWS) {
                throw new ValidationException("VALIDATION_ERROR: в файле больше " + MAX_ROWS
                        + " строк — разделите его на части");
            }

            String name = trim(CsvParser.cell(raw, iName));
            UnitOfMeasure unit = parseUnit(CsvParser.cell(raw, iUnit));
            BigDecimal price = parseDecimal(CsvParser.cell(raw, iPrice));
            BigDecimal pieceWeight = parseDecimal(CsvParser.cell(raw, iPiece));
            String emisCell = trim(CsvParser.cell(raw, iEmis));
            String categoryCell = trim(CsvParser.cell(raw, iCategory));

            int errorsBefore = errors.size();
            if (name.isEmpty()) {
                errors.add(new RowIssue(line, "name", "Нет названия"));
            } else if (name.length() > 255) {
                errors.add(new RowIssue(line, "name", "Название длиннее 255 символов"));
            }
            if (unit == null) {
                errors.add(new RowIssue(line, "unit", "Единица должна быть одна из: кг, л, шт, уп"));
            }
            if (price == null && !trim(CsvParser.cell(raw, iPrice)).isEmpty()) {
                errors.add(new RowIssue(line, "price", "Цена должна быть числом ≥ 0"));
            }
            if (pieceWeight == null && !trim(CsvParser.cell(raw, iPiece)).isEmpty()) {
                errors.add(new RowIssue(line, "pieceWeightG", "Вес штуки должен быть числом > 0"));
            }
            if (unit != null && (unit == UnitOfMeasure.PCS || unit == UnitOfMeasure.PACK)
                    && (pieceWeight == null || pieceWeight.signum() <= 0)) {
                errors.add(new RowIssue(line, "pieceWeightG",
                        "Для «шт»/«уп» нужен вес штуки больше нуля"));
            }
            if (errors.size() != errorsBefore) {
                continue;
            }

            String emisCode = null;
            if (!emisCell.isEmpty()) {
                if (emisCatalogService.exists(emisCell)) {
                    emisCode = emisCell;
                } else {
                    warnings.add(new RowIssue(line, "emis_code",
                            "Код ЕМИСС «" + emisCell + "» не найден в справочнике — привязка не сохранена"));
                }
            }

            ProductCategory category = null;
            if (!categoryCell.isEmpty()) {
                category = categories.get(categoryCell.toLowerCase(Locale.ROOT));
                if (category == null) {
                    category = fallback;
                    warnings.add(new RowIssue(line, "category",
                            "Категория «" + categoryCell + "» неизвестна — использована «Прочее»"));
                }
            }

            ParsedRow row = new ParsedRow(line, name, categoryCell, unit, price, pieceWeight, emisCode);
            boolean isUpdate = upsert(row, category, fallback);
            if (isUpdate) {
                updated++;
            } else {
                created++;
            }
        }

        log.info("Импорт продуктов файлом: строк {}, создано {}, обновлено {}, пропущено {}, ошибок {}",
                dataRows, created, updated, skipped, errors.size());
        return new ImportReport(dataRows, created, updated, skipped, errors, warnings);
    }

    /** true — обновили существующий (ключ name_norm + unit), false — создали. */
    private boolean upsert(ParsedRow row, ProductCategory category, ProductCategory fallback) {
        String nameNorm = normalizeName(row.name());
        Ingredient ingredient = ingredientRepository
                .findByNameNormAndUnit(nameNorm, row.unit())
                .orElse(null);

        boolean isUpdate = ingredient != null;
        if (ingredient == null) {
            ingredient = Ingredient.builder()
                    .name(row.name())
                    .nameNorm(nameNorm)
                    .unit(row.unit())
                    .category(category != null ? category : requireDefault(fallback))
                    .build();
        } else {
            // Обновляем только то, что явно пришло в файле: пустая ячейка = «не менять».
            if (category != null) {
                ingredient.setCategory(category);
            }
        }
        if (row.pieceWeightG() != null) {
            ingredient.setPieceWeightG(row.pieceWeightG());
        }
        if (row.emisCode() != null) {
            ingredient.setEmisCode(row.emisCode());
        }
        ingredient = ingredientRepository.save(ingredient);

        if (row.price() != null) {
            upsertPrice(ingredient, row.price());
        }
        return isUpdate;
    }

    /** Цена на сегодня: повторный импорт обновляет срез той же даты, а не плодит строки. */
    private void upsertPrice(Ingredient ingredient, BigDecimal price) {
        LocalDate today = LocalDate.now();
        IngredientPrice existing = priceRepository
                .findByIngredientIdAndEffectiveFrom(ingredient.getId(), today)
                .orElse(null);
        if (existing != null) {
            existing.setPricePerUnit(price);
            priceRepository.save(existing);
            return;
        }
        priceRepository.save(IngredientPrice.builder()
                .ingredient(ingredient)
                .pricePerUnit(price)
                .currency("RUB")
                .effectiveFrom(today)
                .source("MANUAL")
                .build());
    }

    private ProductCategory requireDefault(ProductCategory fallback) {
        if (fallback == null) {
            throw new NotFoundException("Default category «Прочее» not found");
        }
        return fallback;
    }

    private Map<String, ProductCategory> categoryByName() {
        Map<String, ProductCategory> map = new HashMap<>();
        for (ProductCategory category : categoryRepository.findAll()) {
            map.put(category.getName().toLowerCase(Locale.ROOT), category);
        }
        return map;
    }

    /** «кг/л/шт/уп» из шаблона и английские коды KG/L/PCS/PACK — равноправны. */
    private static UnitOfMeasure parseUnit(String raw) {
        String v = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (v.isEmpty()) return null;
        return switch (v) {
            case "kg", "кг", "килограмм" -> UnitOfMeasure.KG;
            case "l", "л", "литр" -> UnitOfMeasure.L;
            case "pcs", "шт", "штука" -> UnitOfMeasure.PCS;
            case "pack", "уп", "упак", "упаковка" -> UnitOfMeasure.PACK;
            default -> null;
        };
    }

    /** null — ячейка пустая ИЛИ значение нечисловое (различаем по исходной строке). */
    private static BigDecimal parseDecimal(String raw) {
        String v = trim(raw).replace(',', '.').replace(" ", "");
        if (v.isEmpty()) return null;
        try {
            BigDecimal value = new BigDecimal(v);
            return value.signum() < 0 ? null : value;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }

    /** Та же нормализация, что в IngredientService/IngredientImportService. */
    private static String normalizeName(String name) {
        return name.toLowerCase()
                .replace('ё', 'е')
                .replaceAll("\\s+", " ")
                .trim();
    }
}

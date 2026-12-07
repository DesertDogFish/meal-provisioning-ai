package com.provision.service.importcsv;

import com.provision.entity.Ingredient;
import com.provision.entity.IngredientAlias;
import com.provision.entity.RecipeSource;
import com.provision.entity.StagingRecipe;
import com.provision.integration.importer.ImportedRecipe;
import com.provision.integration.importer.JsonLdRecipeImporter;
import com.provision.integration.importer.PoliteFetcher;
import com.provision.repository.IngredientAliasRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.StagingRecipeRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Задача recipe-import-sources, подзадачи 3+4: доставка рецептов из интернета
 * в staging с разбором ингредиентов.
 *
 * Принцип конвейера (раздел C задачи): ничего не попадает в каталог сразу.
 * Импортёр кладёт в тамбур (`staging_recipes`), админ утверждает или отклоняет.
 * Это же снимает вопрос прав: храним структуру и ссылку, а не копию страницы.
 *
 * РАЗДЕЛЕНИЕ ДВУХ СТАТУСОВ (важно не путать):
 * <ul>
 *   <li>{@code status} — решение админа: PENDING / APPROVED / REJECTED;</li>
 *   <li>{@code importStatus} — стадия конвейера: pending (скачали, не разбирали),
 *       mapped (ингредиенты сматчены), failed (скачать/разобрать не удалось).</li>
 * </ul>
 * Смешивать их нельзя: утверждённый рецепт не перестаёт быть «сматченным».
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeImportService {

    private final JsonLdRecipeImporter jsonLd;
    private final PoliteFetcher fetcher;
    private final StagingRecipeRepository stagingRepository;
    private final IngredientRepository ingredientRepository;
    private final IngredientAliasRepository aliasRepository;
    private final com.provision.service.ingredient.IngredientPhraseParser parser;
    private final com.provision.service.ingredient.IngredientMatcher matcher;
    private final com.provision.repository.SyncLogRepository syncLogRepository;
    /**
     * Self-провайдер: {@link #store} помечен {@code @Transactional}, а {@link #importUrls}
     * намеренно без транзакции и вызывает его изнутри класса. Через {@code this}
     * прокси обходится и аннотация не работает — вызываем бин из контекста
     * (тот же приём, что в IntegrationService для @Async).
     */
    private final ObjectProvider<RecipeImportService> selfProvider;

    /** Порог приёма «похожего» совпадения — тот же, что в CSV-импорте. */
    static final double FUZZY_ACCEPT_THRESHOLD = 0.75;

    /** Итог по одному URL. */
    public record UrlResult(
            String url,
            /** queued | duplicate | denied | failed */
            String status,
            Long stagingId,
            String message
    ) {}

    public record ImportRun(
            int queued,
            int duplicates,
            int denied,
            int failed,
            List<UrlResult> results
    ) {}

    /**
     * Скачать и положить в staging набор страниц.
     *
     * Один упавший URL не останавливает остальные: владелец присылает пачку,
     * и отказ на одной странице не должен обнулять работу по десяти другим.
     *
     * Транзакции здесь НЕТ намеренно. Раньше стоял {@code @Transactional}, и
     * ошибка одного URL помечала всю транзакцию rollback-only — в итоге отчёт
     * об успешно импортированных терялся вместе с ними (поймано PL-05).
     * Каждая запись в тамбур коммитится своей транзакцией в {@link #store},
     * поэтому «частичный успех» — нормальное и наблюдаемое состояние.
     */
    public ImportRun importUrls(List<String> urls) {
        int queued = 0, duplicates = 0, denied = 0, failed = 0;
        List<UrlResult> results = new ArrayList<>();

        for (String url : urls) {
            String clean = url == null ? "" : url.trim();
            if (clean.isEmpty()) continue;

            // Повторная скачка того же URL порождает дубль в тамбуре, который
            // админу придётся отклонять руками. Уникальный индекс в БД есть,
            // но проверка заранее даёт понятный ответ «уже импортирован».
            if (stagingRepository.existsBySourceUrl(clean)) {
                duplicates++;
                results.add(new UrlResult(clean, "duplicate", null, "Уже импортирован"));
                continue;
            }

            try {
                String html = fetcher.fetch(clean);
                ImportedRecipe imported = jsonLd.fromHtml(html, clean);
                StagingRecipe saved = self().store(imported);
                queued++;
                results.add(new UrlResult(clean, "queued", saved.getId(),
                        imported.isUsable() ? "Добавлен в тамбур" : "Добавлен с предупреждениями"));
            } catch (PoliteFetcher.FetchDenied e) {
                denied++;
                results.add(new UrlResult(clean, "denied", null, e.getMessage()));
            } catch (PoliteFetcher.FetchFailed e) {
                failed++;
                results.add(new UrlResult(clean, "failed", null, e.getMessage()));
            } catch (Exception e) {
                failed++;
                log.warn("Импорт {} упал: {}", clean, e.getMessage());
                results.add(new UrlResult(clean, "failed", null,
                        e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
            }
        }

        log.info("Импорт рецептов: в тамбуре {}, дублей {}, отказов robots {}, ошибок {}",
                queued, duplicates, denied, failed);

        // п.10 задачи: импорт виден в журнале синков рядом с ценами и ЕМИСС.
        // Без записи «сколько скачали/упало» владелец не узнает, что конвейер
        // перестал работать, — импорт молча вернёт нули.
        writeSyncLog(urls.size(), queued, failed + denied);

        return new ImportRun(queued, duplicates, denied, failed, results);
    }

    /**
     * Запись в журнал синков. Падение журнала НЕ должно ронять импорт:
     * данные уже в тамбуре, а запись — учёт. Поэтому ловим и логируем.
     */
    private void writeSyncLog(int requested, int created, int errors) {
        try {
            com.provision.entity.SyncLog entry = com.provision.entity.SyncLog.builder()
                    .provider("RECIPE_IMPORT")
                    .type("IMPORT")
                    .status(errors == 0 ? "SUCCESS" : (created == 0 ? "ERROR" : "PARTIAL"))
                    .triggeredBy("MANUAL")
                    .startedAt(LocalDateTime.now())
                    .finishedAt(LocalDateTime.now())
                    .createdCount(created)
                    .updatedCount(0)
                    .errorCount(errors)
                    .build();
            syncLogRepository.save(entry);
        } catch (Exception e) {
            log.warn("Не удалось записать импорт в журнал синков (данные в тамбуре сохранены): {}",
                    e.getMessage());
        }
    }

    /** Прокси этого бина (см. selfProvider); в тестах без контекста — сам объект. */
    private RecipeImportService self() {
        return selfProvider != null ? selfProvider.getObject() : this;
    }

    /** Разложить нормализованный рецепт в staging с разбором состава. */
    @Transactional
    public StagingRecipe store(ImportedRecipe imported) {
        List<String> warnings = new ArrayList<>(imported.warnings());
        List<Map<String, Object>> mapped = mapIngredients(imported.ingredientLines(), warnings);

        String importStatus;
        if (!imported.isUsable()) {
            importStatus = "failed";
        } else if (mapped.isEmpty()) {
            // Скачали, но ни один ингредиент не распознан — это НЕ mapped:
            // админ должен видеть, что рецепт пустой по составу.
            importStatus = "failed";
            warnings.add("Ни один ингредиент не сматчен");
        } else {
            importStatus = "mapped";
        }

        StagingRecipe entity = StagingRecipe.builder()
                .source(RecipeSource.IMPORT)
                .rawPayload(imported.rawPayload() == null || imported.rawPayload().isEmpty()
                        ? Map.of("ingredients", imported.ingredientLines() == null
                                ? List.of() : imported.ingredientLines())
                        : imported.rawPayload())
                .status("PENDING")
                .suggestedName(truncate(imported.name(), 255))
                .sourceId(imported.sourceId())
                .sourceUrl(truncate(imported.sourceUrl(), 2048))
                .sourceName(truncate(imported.sourceName(), 255))
                .importStatus(importStatus)
                .importedAt(LocalDateTime.now())
                .parseWarnings(warnings)
                .steps(imported.steps())
                // Сматченный состав кладём в существующее jsonb-поле: так тамбур
                // показывает админу и текст источника, и наши продукты рядом.
                .suggestedIngredients(Map.of(
                        "lines", imported.ingredientLines() == null ? List.of() : imported.ingredientLines(),
                        "mapped", mapped))
                .build();

        return stagingRepository.save(entity);
    }

    /**
     * Разбор строк состава → записи `{line, ingredientId, name, amount}`.
     *
     * Порядок поиска тот же, что в CSV-импорте (и на экране «Разобрать»):
     * синоним → точное совпадение → SUGGESTED при уверенности ≥ 0.75.
     * Каждый неточный случай пишется в предупреждения:
     * `mapped` — это «мы решили», и решение должно быть видно.
     */
    private List<Map<String, Object>> mapIngredients(List<String> lines, List<String> warnings) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (lines == null || lines.isEmpty()) return out;

        List<Ingredient> catalog = ingredientRepository.findAllOrderByname();

        for (String line : lines) {
            if (line == null || line.isBlank()) continue;

            com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase parsed = parser.parse(line);
            if (parsed == null || parsed.name() == null || parsed.name().isBlank()) {
                warnings.add("Не разобрано: «" + line + "»");
                continue;
            }

            Ingredient found = findByAlias(parsed.nameNorm());
            java.math.BigDecimal amount = null;

            if (found == null) {
                com.provision.service.ingredient.IngredientMatcher.MatchResult match =
                        matcher.match(parsed, catalog);
                if (match == null || match.status()
                        == com.provision.service.ingredient.IngredientMatcher.Status.UNRESOLVED) {
                    warnings.add("Продукт не найден: «" + parsed.name() + "»");
                    continue;
                }
                if (match.status()
                        == com.provision.service.ingredient.IngredientMatcher.Status.SUGGESTED) {
                    if (match.confidence() < FUZZY_ACCEPT_THRESHOLD) {
                        warnings.add("Похоже, но уверенность "
                                + Math.round(match.confidence() * 100) + "% (не применён): «"
                                + parsed.name() + "» → «" + match.ingredient().getName() + "»");
                        continue;
                    }
                    warnings.add("Принято по сходству " + Math.round(match.confidence() * 100)
                            + "%: «" + parsed.name() + "» → «" + match.ingredient().getName() + "»");
                }
                found = match.ingredient();
                amount = match.amount();
            }

            Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("line", line);
            row.put("ingredientId", found.getId());
            row.put("name", found.getName());
            row.put("amount", amount);
            row.put("unit", found.getUnit() == null ? null : found.getUnit().name());
            // Флаг важен админу: «по вкусу» не имеет числа, и утверждать такой
            // рецепт без решения — значит получить дыру в закупке.
            row.put("vague", parsed.isVague() || amount == null);
            out.add(row);
        }
        return out;
    }

    private Ingredient findByAlias(String nameNorm) {
        if (nameNorm == null || nameNorm.isBlank()) return null;
        IngredientAlias alias = aliasRepository.findByAliasNorm(nameNorm).orElse(null);
        if (alias == null) return null;
        return ingredientRepository.findById(alias.getIngredientId()).orElse(null);
    }

    private String truncate(String v, int max) {
        if (v == null) return null;
        return v.length() <= max ? v : v.substring(0, max);
    }
}

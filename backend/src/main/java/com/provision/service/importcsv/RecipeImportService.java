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
        List<Map<String, Object>> unresolved = new ArrayList<>();
        List<Map<String, Object>> mapped = mapIngredients(imported.ingredientLines(), warnings, unresolved);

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
                        "mapped", mapped,
                        // k694: несматченные строки — не «просто предупреждение»: они лежат
                        // в тамбуре отдельным списком, чтобы экран разбора их видел и не терял.
                        "unresolved", unresolved))
                .imageUrl(truncate(imported.imageUrl(), 2048))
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
    private List<Map<String, Object>> mapIngredients(List<String> lines, List<String> warnings,
                                                     List<Map<String, Object>> unresolved) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (lines == null || lines.isEmpty()) return out;

        List<Ingredient> catalog = ingredientRepository.findAllOrderByname();
        // k694: дубли строк («соль» дважды) не должны дать два recipe_ingredients —
        // уникальный индекс (recipe, ingredient) иначе уронит approve.
        Map<Long, Map<String, Object>> byIngredient = new java.util.LinkedHashMap<>();

        for (String line : lines) {
            if (line == null || line.isBlank()) continue;

            com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase parsed = parser.parse(line);
            if (parsed == null || parsed.name() == null || parsed.name().isBlank()) {
                warnings.add("Не разобрано: «" + line + "»");
                unresolved.add(unresolvedRow(line, "не разобрана строка состава"));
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
                    unresolved.add(unresolvedRow(line, "продукт не найден в каталоге"));
                    continue;
                }
                if (match.status()
                        == com.provision.service.ingredient.IngredientMatcher.Status.SUGGESTED) {
                    if (match.confidence() < FUZZY_ACCEPT_THRESHOLD) {
                        warnings.add("Похоже, но уверенность "
                                + Math.round(match.confidence() * 100) + "% (не применён): «"
                                + parsed.name() + "» → «" + match.ingredient().getName() + "»");
                        unresolved.add(unresolvedRow(line, "похоже на «"
                                + match.ingredient().getName() + "», но уверенность "
                                + Math.round(match.confidence() * 100) + "%"));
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

            Map<String, Object> existing = byIngredient.get(found.getId());
            if (existing != null) {
                // Дубль: складываем количества, если оба известны и в одной единице.
                java.math.BigDecimal a = (java.math.BigDecimal) existing.get("amount");
                java.math.BigDecimal sum = a == null || amount == null ? null : a.add(amount);
                existing.put("amount", sum);
                existing.put("vague", Boolean.TRUE.equals(existing.get("vague")) || sum == null);
                warnings.add("Дубль в составе: «" + found.getName() + "» объединён в одну позицию");
                continue;
            }
            byIngredient.put(found.getId(), row);
            out.add(row);
        }
        return out;
    }

    /** Строка очереди разбора: что не сматчили и почему. */
    private static Map<String, Object> unresolvedRow(String line, String reason) {
        Map<String, Object> row = new java.util.LinkedHashMap<>();
        row.put("line", line);
        row.put("reason", reason);
        return row;
    }

    // ---------- k694: разбор по URL с отчётом сопоставления ----------

    /** Одна сматченная строка состава в отчёте. */
    public record MatchedLine(
            String line, Long ingredientId, String ingredientName, String unit,
            java.math.BigDecimal amount, boolean vague) {}

    /** Строка, которую не удалось привязать к каталогу (не потеряна: лежит в тамбуре). */
    public record UnresolvedLine(String line, String reason) {}

    /**
     * Ответ {@code POST /admin/recipes/import}: черновик рецепта + отчёт сопоставления.
     *
     * <p>{@code status}: {@code queued} — новый черновик в тамбуре; {@code duplicate} —
     * этот URL уже импортировали (второй раз страницу не качаем); {@code failed} —
     * страницу не удалось скачать/разобрать (причина в warnings).</p>
     */
    public record DraftReport(
            String status,
            Long stagingId,
            String importStatus,
            String url,
            String name,
            String imageUrl,
            String sourceUrl,
            String sourceId,
            String sourceName,
            String steps,
            List<MatchedLine> matched,
            List<UnresolvedLine> unresolved,
            List<String> warnings) {}

    /**
     * Скачать страницу по URL, разобрать schema.org/Recipe, сматчить состав и
     * положить черновик в тамбур. Ничего не публикует в каталоге — approve отдельно.
     */
    public DraftReport importDraft(String url) {
        String normalized = url == null ? "" : url.trim();
        if (normalized.isEmpty()
                || !(normalized.startsWith("http://") || normalized.startsWith("https://"))) {
            throw new com.provision.exception.ValidationException(
                    "VALIDATION_ERROR: нужен http(s)-адрес страницы с рецептом");
        }

        StagingRecipe existing = stagingRepository
                .findFirstBySourceUrlOrderByIdDesc(normalized).orElse(null);
        if (existing != null) {
            return toDraft(existing, "duplicate", List.of("Этот адрес уже импортирован — "
                    + "черновик в тамбуре, повторно страницу не качаем"));
        }

        String html;
        try {
            html = fetcher.fetch(normalized);
        } catch (PoliteFetcher.FetchDenied e) {
            return failedDraft(normalized, "Источник запрещает скачивание: " + e.getMessage());
        } catch (PoliteFetcher.FetchFailed e) {
            return failedDraft(normalized, "Страница не скачалась: " + e.getMessage());
        } catch (RuntimeException e) {
            return failedDraft(normalized, "Страница не скачалась: " + e.getMessage());
        }

        ImportedRecipe imported = jsonLd.fromHtml(html, normalized);
        StagingRecipe saved = self().store(imported);
        return toDraft(saved, "failed".equals(saved.getImportStatus()) ? "failed" : "queued",
                List.of());
    }

    private DraftReport failedDraft(String url, String message) {
        return new DraftReport("failed", null, "failed", url, null, null, url, null, null,
                null, List.of(), List.of(), List.of(message));
    }

    @SuppressWarnings("unchecked")
    private DraftReport toDraft(StagingRecipe staging, String status, List<String> extraWarnings) {
        List<String> warnings = new ArrayList<>(extraWarnings);
        if (staging.getParseWarnings() != null) {
            warnings.addAll(staging.getParseWarnings());
        }
        List<MatchedLine> matched = new ArrayList<>();
        List<UnresolvedLine> unresolved = new ArrayList<>();
        Map<String, Object> suggested = staging.getSuggestedIngredients();
        if (suggested != null) {
            Object mapped = suggested.get("mapped");
            if (mapped instanceof List<?> list) {
                for (Object item : list) {
                    if (!(item instanceof Map<?, ?> raw)) continue;
                    Map<String, Object> m = (Map<String, Object>) raw;
                    matched.add(new MatchedLine(
                            (String) m.get("line"),
                            m.get("ingredientId") == null ? null
                                    : ((Number) m.get("ingredientId")).longValue(),
                            (String) m.get("name"),
                            (String) m.get("unit"),
                            m.get("amount") == null ? null
                                    : new java.math.BigDecimal(m.get("amount").toString()),
                            Boolean.TRUE.equals(m.get("vague"))));
                }
            }
            Object unresolvedRaw = suggested.get("unresolved");
            if (unresolvedRaw instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> raw) {
                        Map<String, Object> m = (Map<String, Object>) raw;
                        unresolved.add(new UnresolvedLine(
                                (String) m.get("line"), (String) m.get("reason")));
                    }
                }
            }
        }
        return new DraftReport(status, staging.getId(), staging.getImportStatus(),
                staging.getSourceUrl(), staging.getSuggestedName(), staging.getImageUrl(),
                staging.getSourceUrl(), staging.getSourceId(), staging.getSourceName(),
                staging.getSteps(), matched, unresolved, warnings);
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

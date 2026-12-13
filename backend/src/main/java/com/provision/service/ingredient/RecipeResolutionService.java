package com.provision.service.ingredient;

import com.provision.entity.Ingredient;
import com.provision.entity.IngredientMapping;
import com.provision.entity.Recipe;
import com.provision.entity.RecipeIngredient;
import com.provision.entity.ResolutionDecision;
import com.provision.entity.UnitOfMeasure;
import com.provision.repository.IngredientMappingRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.RecipeRepository;
import com.provision.repository.ResolutionDecisionRepository;
import com.provision.service.ingredient.IngredientMatcher.MatchResult;
import com.provision.service.ingredient.IngredientMatcher.Status;
import com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Задача recipe-ingredient-resolution, подзадачи 4, 8, 9.
 *
 * Прогон разбора: берёт строки состава всех рецептов, парсит «имя как написано»
 * и матчит на продукты. Результат — единый список нерешённых, сгруппированный
 * ПО НАЗВАНИЮ (одно «молоко» из 20 рецептов — одна карточка, а не 20).
 *
 * <b>Ничего не создаётся молча</b> (решение владельца): этот сервис только
 * классифицирует и предлагает. Создание продукта — отдельное явное действие
 * человека на экране «Разобрать» (см. {@link #applyResolution}).
 *
 * <b>Идемпотентность:</b> повторный прогон не плодит записи — точные совпадения
 * пишутся в кэш через upsert (unique source+name_norm), фаззи и нерешённые
 * пересчитываются на чтение.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeResolutionService {

    private final RecipeRepository recipeRepository;
    private final IngredientRepository ingredientRepository;
    private final IngredientMappingRepository mappingRepository;
    private final ResolutionDecisionRepository decisionRepository;
    private final IngredientPhraseParser parser;
    private final IngredientMatcher matcher;

    // ---------- модели для UI ----------

    /** Одна строка-упоминание: где встретилось. */
    public record Occurrence(
            Long recipeId,
            String recipeName,
            String raw,
            BigDecimal amount
    ) {}

    /**
     * Кандидат «Похожие продукты».
     *
     * `id == null` — продукта ещё нет: экран предложит завести его из названия
     * («Создать «Трюфель»»). Подсказывать несуществующий продукт честнее, чем
     * подгонять название под соседний.
     */
    public record SimilarCandidate(
            Long id,
            String name,
            String unit,
            double confidence,
            boolean isNew
    ) {}

    /**
     * Карточка экрана «Разобрать»: одно название и все его упоминания.
     *
     * @param similar кандидаты нечёткого совпадения; экран показывает их отдельным
     *                блоком и связывает ТОЛЬКО по кнопке. Для RESOLVED — пусто:
     *                точное совпадение уже применено и задачи не создаёт.
     */
    public record ResolutionItem(
            String nameNorm,
            String displayName,
            List<Occurrence> occurrences,
            int usageCount,
            Status status,
            Long suggestedIngredientId,
            String suggestedIngredientName,
            String suggestedUnit,
            BigDecimal suggestedAmount,
            double confidence,
            String vagueness,
            List<SimilarCandidate> similar
    ) {}

    /**
     * Сводка прогона: метрики «решено N из M».
     *
     * Поле {@code autoLinked} аддитивно: AUTO_LINKED тоже считается внутри
     * {@code suggested}, поэтому старая сумма total = resolved + suggested + unresolved
     * остаётся верной для старых клиентов.
     */
    public record ResolutionSummary(
            int total,
            int resolved,
            int suggested,
            int unresolved,
            /** k1697: названия, отклонённые админом (входят в total). */
            int rejected,
            int percentResolved,
            int autoLinked
    ) {}

    public record ResolutionReport(ResolutionSummary summary, List<ResolutionItem> items) {}

    // ---------- прогон ----------

    /**
     * Полный прогон разбора по всем рецептам.
     *
     * @param writeCache писать ли в кэш маппинга точные совпадения и AUTO_LINKED-предложения
     */
    @Transactional
    public ResolutionReport run(boolean writeCache) {
        List<Recipe> recipes = recipeRepository.findAllWithIngredients();
        // findAllOrderByname уже фильтрует trip_id IS NULL — берём только глобальный каталог
        List<Ingredient> pool = ingredientRepository.findAllOrderByname();
        // k2459: имена каталога - подсказка парсеру, чтобы он не выдёргивал вес из имени
        // продукта («Тушенка говяжья 325 г»): exact по raw важнее разбора на количество/единицу.
        Set<String> poolNames = new HashSet<>();
        for (Ingredient ing : pool) {
            poolNames.add(ing.getNameNorm() != null
                    ? ing.getNameNorm()
                    : IngredientPhraseParser.normalizeName(ing.getName()));
        }

        // k1697: отклонённые админом названия не предлагаем снова. Читаем ОДНИМ
        // запросом на прогон: решение человека важнее матчинга, но не должно
        // превращаться в N запросов внутри цикла по рецептам.
        Set<String> rejectedNames = new HashSet<>();
        for (ResolutionDecision d : decisionRepository.findByDecision(ResolutionDecision.Decision.REJECTED)) {
            rejectedNames.add(d.getNameNorm());
        }

        // группируем по нормализованному имени: одно «молоко» = одна карточка
        Map<String, List<Occurrence>> byName = new LinkedHashMap<>();
        Map<String, ParsedPhrase> sample = new LinkedHashMap<>();

        for (Recipe recipe : recipes) {
            for (RecipeIngredient ri : recipe.getIngredients()) {
                Ingredient ing = ri.getIngredient();
                String rawName = ing != null && ing.getName() != null ? ing.getName() : "";
                ParsedPhrase parsed = parser.parse(rawName, poolNames);
                String key = parsed.nameNorm().isEmpty()
                        ? rawName.toLowerCase().strip()
                        : parsed.nameNorm();
                if (key.isEmpty()) continue;

                byName.computeIfAbsent(key, k -> new ArrayList<>())
                        .add(new Occurrence(recipe.getId(), recipe.getName(), rawName, ri.getAmount()));
                // для матчинга используем единицу продукта, а не «как написано»:
                // в базе хранится уже нормализованная единица (KG/L/PCS/PACK)
                sample.putIfAbsent(key, parsed);
            }
        }

        List<ResolutionItem> items = new ArrayList<>();
        int resolved = 0, suggested = 0, unresolved = 0, autoLinked = 0, rejected = 0;

        for (Map.Entry<String, List<Occurrence>> e : byName.entrySet()) {
            String key = e.getKey();
            List<Occurrence> occ = e.getValue();
            ParsedPhrase parsed = sample.get(key);

            // k1697: отклонённое название остаётся в отчёте (вкладка «Отклонено»),
            // но не матчится и не пишется в кэш. similar пуст: предлагать нечего,
            // пока админ не вернёт название в работу.
            if (rejectedNames.contains(key)) {
                rejected++;
                items.add(new ResolutionItem(
                        key,
                        occ.get(0).raw(),
                        occ,
                        occ.size(),
                        Status.REJECTED,
                        null,
                        null,
                        null,
                        null,
                        0,
                        parsed.vagueness().name(),
                        List.of()));
                continue;
            }

            // Кэш: если это имя уже сопоставлено раньше - берём решение оттуда.
            // k2459: MANUAL важнее RECIPE_TEXT. /apply пишет MANUAL, а прогон читал только
            // RECIPE_TEXT - после перезагрузки подтверждённая связь снова становилась
            // предложением. Ручное решение человека не перетирается автоматикой.
            var cached = mappingRepository.findBySourceAndNameNorm(IngredientMapping.Source.MANUAL, key);
            if (cached.isEmpty()) {
                cached = mappingRepository.findBySourceAndNameNorm(IngredientMapping.Source.RECIPE_TEXT, key);
            }
            MatchResult result;
            if (cached.isPresent()) {
                Ingredient ing = cached.get().getIngredient();
                result = new MatchResult(Status.RESOLVED, ing,
                        parsed.amount() == null ? BigDecimal.ZERO : parsed.amount(),
                        cached.get().getConfidence().doubleValue());
            } else {
                result = matcher.match(parsed, pool);
            }

            switch (result.status()) {
                case RESOLVED -> resolved++;
                case AUTO_LINKED -> {
                    autoLinked++;
                    // аддитивно: старая сводка считала любое предложение в suggested
                    suggested++;
                }
                case SUGGESTED -> suggested++;
                case UNRESOLVED -> unresolved++;
                // недостижимо: отвергнутые обработаны выше; ветка нужна для
                // исчерпывающего switch при добавлении статуса
                case REJECTED -> rejected++;
            }

            // В кэш пишем ТОЛЬКО точные совпадения. AUTO_LINKED — предложение высокой
            // уверенности, но НЕ подтверждение: если записать его в ingredient_mapping,
            // следующий прогон коротко-циклится в RESOLVED и связь станет автоматической,
            // что прямо запрещено ADR (дубли-близнецы «Молоко»/«Молоко 3%»).
            // Предложение остаётся в items с реальным confidence до решения админа.
            if (writeCache && cached.isEmpty() && result.status() == Status.RESOLVED
                    && result.ingredient() != null) {
                saveMapping(key, occ.get(0).raw(), result.ingredient(), result.confidence());
            }

            items.add(new ResolutionItem(
                    key,
                    occ.get(0).raw(),
                    occ,
                    occ.size(),
                    result.status(),
                    result.ingredient() != null ? result.ingredient().getId() : null,
                    result.ingredient() != null ? result.ingredient().getName() : null,
                    result.ingredient() != null ? String.valueOf(result.ingredient().getUnit()) : null,
                    result.amount(),
                    result.confidence(),
                    parsed.vagueness().name(),
                    similarCandidates(parsed, pool, result)
            ));
        }

        // Сортировка: сначала то, что требует человека (в очереди — по частоте),
        // затем уже решённое. Так экран сразу показывает главное.
        items.sort(Comparator
                .comparingInt((ResolutionItem i) -> switch (i.status()) {
                    case UNRESOLVED -> 0;
                    case SUGGESTED -> 1;
                    case AUTO_LINKED -> 2;
                    case RESOLVED -> 3;
                    case REJECTED -> 4;
                })
                .thenComparing(Comparator.comparingInt(ResolutionItem::usageCount).reversed())
                .thenComparing(ResolutionItem::displayName));

        int total = items.size();
        int percent = total == 0 ? 100 : Math.round(resolved * 100f / total);
        return new ResolutionReport(
                new ResolutionSummary(total, resolved, suggested, unresolved, rejected, percent, autoLinked),
                items);
    }

    /**
     * «Похожие продукты» для карточки.
     *
     * Решение владельца 05.12.2026: похожее НЕ применяется само, поэтому экран
     * должен видеть всех кандидатов выше порога, а не только лучшего. Если
     * ничего не нашли — предлагаем завести новый продукт из того же названия:
     * человеку нужно действие, а не тупик.
     */
    private List<SimilarCandidate> similarCandidates(ParsedPhrase parsed,
                                                     List<Ingredient> pool,
                                                     MatchResult result) {
        if (result.status() == Status.RESOLVED) {
            return List.of();
        }
        List<SimilarCandidate> out = new ArrayList<>();
        for (MatchResult m : matcher.suggest(parsed, pool)) {
            Ingredient ing = m.ingredient();
            if (ing == null || out.size() >= 4) break;
            out.add(new SimilarCandidate(ing.getId(), ing.getName(),
                    ing.getUnit() == null ? null : ing.getUnit().name(),
                    Math.round(m.confidence() * 1000d) / 1000d, false));
        }
        // «Создать …» показываем только когда кандидатов нет совсем: иначе оно
        // подталкивает плодить дубль рядом с почти-точным совпадением.
        if (out.isEmpty()) {
            out.add(new SimilarCandidate(null, parsed.name(), null, 0, true));
        }
        return out;
    }

    /** Только сводка — для бейджа в меню (без тяжёлого списка). */
    @Transactional(readOnly = true)
    public ResolutionSummary summary() {
        ResolutionReport r = run(false);
        return r.summary();
    }

    /**
     * Применить решение человека: связать внешнее имя с продуктом.
     * Источник — MANUAL: ручное решение не перетирается автоматикой.
     */
    @Transactional
    public IngredientMapping applyResolution(String externalName, String nameNorm,
                                             Long ingredientId, IngredientMapping.Source source) {
        Ingredient ingredient = ingredientRepository.findById(ingredientId)
                .orElseThrow(() -> new com.provision.exception.NotFoundException(
                        "Ingredient not found with id: " + ingredientId));
        String norm = (nameNorm == null || nameNorm.isBlank())
                ? IngredientPhraseParser.normalizeName(externalName)
                : nameNorm;
        return saveMapping(norm, externalName, ingredient, 1.0,
                source == null ? IngredientMapping.Source.MANUAL : source);
    }

    /** Сколько названий отклонено админом (для сводки/вкладки «Отклонено»). */
    @Transactional(readOnly = true)
    public int ignoredCount() {
        return (int) decisionRepository.countByDecision(ResolutionDecision.Decision.REJECTED);
    }

    // ---------- решения админа (k1697) ----------

    /** Решение по названию в форме, которую отдаёт клиент. */
    public record DecisionView(String nameNorm, String externalName, String decision,
                               LocalDateTime updatedAt) {}

    /**
     * Все сохранённые решения: от новых к старым (клиент сливает их с локальной БД).
     *
     * k2484: legacy-строки TASTE не отдаём — клиент больше не знает такого решения,
     * а для него «по вкусу» = количество 0. Строки остаются в БД (не удаляем чужие
     * данные), просто читаются как no-op.
     */
    @Transactional(readOnly = true)
    public List<DecisionView> decisions() {
        return decisionRepository.findAllByOrderByUpdatedAtDesc().stream()
                .filter(row -> row.getDecision() != ResolutionDecision.Decision.TASTE)
                .map(RecipeResolutionService::toDecisionView)
                .toList();
    }

    /**
     * Сохранить решение по названию (upsert по паре name_norm+decision).
     * Повторный вызов с тем же значением не плодит запись — идемпотентность.
     */
    @Transactional
    public DecisionView setDecision(String nameNorm, String externalName,
                                    ResolutionDecision.Decision decision) {
        if (decision == null) {
            throw new IllegalArgumentException("decision is required");
        }
        if (decision == ResolutionDecision.Decision.TASTE) {
            // k2484: «по вкусу» = 0, отдельного решения нет. Старое значение можно
            // снять через clearDecision, но записать заново нельзя.
            throw new IllegalArgumentException("TASTE is retired: use amount 0");
        }
        String norm = (nameNorm == null || nameNorm.isBlank())
                ? IngredientPhraseParser.normalizeName(externalName)
                : nameNorm;
        if (norm == null || norm.isBlank()) {
            throw new IllegalArgumentException("nameNorm is required");
        }
        ResolutionDecision row = decisionRepository
                .findByDecisionAndNameNorm(decision, norm)
                .orElseGet(() -> ResolutionDecision.builder()
                        .decision(decision)
                        .nameNorm(norm)
                        .build());
        row.setExternalName(externalName == null || externalName.isBlank() ? norm : externalName);
        return toDecisionView(decisionRepository.save(row));
    }

    /** Снять решение (например, «вернуть отклонённое в работу»). Повтор не падает. */
    @Transactional
    public void clearDecision(String nameNorm, ResolutionDecision.Decision decision) {
        if (nameNorm == null || nameNorm.isBlank() || decision == null) return;
        decisionRepository.deleteByDecisionAndNameNorm(decision, nameNorm);
    }

    private static DecisionView toDecisionView(ResolutionDecision row) {
        return new DecisionView(
                row.getNameNorm(),
                row.getExternalName(),
                row.getDecision().name(),
                row.getUpdatedAt());
    }

    private IngredientMapping saveMapping(String nameNorm, String externalName,
                                          Ingredient ingredient, double confidence) {
        return saveMapping(nameNorm, externalName, ingredient, confidence,
                IngredientMapping.Source.RECIPE_TEXT);
    }

    private IngredientMapping saveMapping(String nameNorm, String externalName,
                                          Ingredient ingredient, double confidence,
                                          IngredientMapping.Source source) {
        var existing = mappingRepository.findBySourceAndNameNorm(source, nameNorm);
        IngredientMapping m = existing.orElseGet(() -> IngredientMapping.builder()
                .source(source)
                .nameNorm(nameNorm)
                .externalName(externalName)
                .build());
        m.setIngredient(ingredient);
        m.setExternalName(externalName);
        m.setConfidence(BigDecimal.valueOf(confidence).setScale(2, java.math.RoundingMode.HALF_UP));
        return mappingRepository.save(m);
    }

    /** Единица продукта как текст (для предзаполнения формы создания). */
    public static String unitLabel(UnitOfMeasure unit) {
        return unit == null ? "" : unit.name();
    }
}

package com.provision.service.ingredient;

import com.provision.entity.Ingredient;
import com.provision.entity.UnitOfMeasure;
import com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Задача recipe-ingredient-resolution (tasks/recipe-ingredient-resolution.md), подзадача 2.
 *
 * Матчинг разобранной строки на {@link Ingredient} по ступеням:
 * <ol>
 *   <li><b>точное</b> совпадение {@code name_norm} + единица → {@link Status#RESOLVED},
 *       применяется автоматически (решение владельца);</li>
 *   <li><b>высокое сходство</b> (≥ {@code autoLinkThreshold}, но &lt; 1.0) →
 *       {@link Status#AUTO_LINKED}: предложение высокой уверенности, пишется в кэш
 *       {@code ingredient_mapping}, но <b>всё ещё требует подтверждения админа</b>
 *       и {@link MatchResult#isAutoApplicable()} остаётся {@code false};</li>
 *   <li><b>фаззи</b> (сходство названий выше порога) → {@link Status#SUGGESTED},
 *       НЕ применяется без подтверждения;</li>
 *   <li>иначе → {@link Status#UNRESOLVED} — в очередь «Разобрать».</li>
 * </ol>
 *
 * Почему ступеней несколько, а не одна: главный риск задачи — «дубли-близнецы».
 * Молчаливое автоприменение фаззи создало бы «Молоко» и «Молоко 3%» рядом.
 * Порог фаззи в конфиге ({@code provision.resolution.fuzzy-threshold}), по умолчанию 0.75;
 * порог автосвязывания ({@code provision.resolution.auto-link-threshold}), по умолчанию 0.95.
 * AUTO_LINKED — <b>не</b> автоприменение: меняется только кэш предложений, состав рецепта
 * остаётся нетронутым до решения человека. Обычное фаззи остаётся SUGGESTED.
 *
 * Единицы могут не совпадать (рецепт «молоко, мл» — продукт в литрах): тогда
 * количество пересчитывается через {@link UnitOfMeasure#toGrams}. Если пересчёт
 * невозможен (штуки без веса) — это не ошибка, а повод показать кандидата
 * без пересчёта.
 */
@Component
public class IngredientMatcher {

    public enum Status {
        /** точное совпадение — можно применять сразу */
        RESOLVED,
        /**
         * Высокоуверенное совпадение (сходство ≥ порога автосвязывания, но &lt; 1.0).
         * Предложение пишется в кэш {@code ingredient_mapping} с РЕАЛЬНЫМ confidence,
         * чтобы следующий прогон был быстрым. <b>Требует подтверждения админа</b>:
         * {@link MatchResult#isAutoApplicable()} остаётся {@code false}, состав рецепта
         * молча не меняется. Обычное фаззи остаётся {@link #SUGGESTED}.
         */
        AUTO_LINKED,
        /** есть кандидат, нужно подтверждение человеком */
        SUGGESTED,
        /** ничего не нашли — в очередь разбора */
        UNRESOLVED,
        /**
         * Название отклонено админом (k1697): это решение человека, а не ступень
         * матчинга. Значение живёт в том же enum, чтобы DTO отчёта не заводил
         * второй параллельный статус; {@link MatchResult#isAutoApplicable()}
         * для него всегда false.
         */
        REJECTED
    }

    /**
     * Результат матчинга.
     *
     * @param status     ступень
     * @param ingredient найденный продукт (для RESOLVED/AUTO_LINKED/SUGGESTED)
     * @param amount     количество, пересчитанное в единицу продукта (null — пересчёт невозможен)
     * @param confidence сходство 0..1 (для точного совпадения — 1)
     */
    public record MatchResult(
            Status status,
            Ingredient ingredient,
            BigDecimal amount,
            double confidence
    ) {
        public boolean isAutoApplicable() {
            return status == Status.RESOLVED;
        }

        public static MatchResult unresolved() {
            return new MatchResult(Status.UNRESOLVED, null, null, 0);
        }
    }

    private final double fuzzyThreshold;
    private final double autoLinkThreshold;

    /**
     * Оба порога конфигурируются. Конструктор удобен и для тестов:
     * Spring подставляет значения из свойств (или дефолты 0.75 / 0.95).
     */
    public IngredientMatcher(
            @Value("${provision.resolution.fuzzy-threshold:0.75}") double fuzzyThreshold,
            @Value("${provision.resolution.auto-link-threshold:0.95}") double autoLinkThreshold) {
        this.fuzzyThreshold = Math.max(0.0, Math.min(1.0, fuzzyThreshold));
        this.autoLinkThreshold = Math.max(0.0, Math.min(1.0, autoLinkThreshold));
    }

    /** Порог, который реально применён (для тестов и логов). */
    public double fuzzyThreshold() {
        return fuzzyThreshold;
    }

    /** Порог автосвязывания (выше фаззи, строго ниже точного совпадения). */
    public double autoLinkThreshold() {
        return autoLinkThreshold;
    }

    /**
     * Подобрать продукт для разобранной строки.
     *
     * @param parsed    результат парсера
     * @param candidates все продукты, доступные для сопоставления (уже отфильтрованные
     *                  по scope: глобальные или похода)
     */
    public MatchResult match(ParsedPhrase parsed, List<Ingredient> candidates) {
        if (parsed == null || candidates == null || candidates.isEmpty()) {
            return MatchResult.unresolved();
        }
        String wanted = parsed.nameNorm();
        if (wanted.isEmpty()) {
            return MatchResult.unresolved();
        }

        // --- ступень 1: точное совпадение по name_norm (+ единица, если она известна)
        List<Ingredient> exact = new ArrayList<>();
        for (Ingredient ing : candidates) {
            String norm = ing.getNameNorm() != null
                    ? ing.getNameNorm()
                    : IngredientPhraseParser.normalizeName(ing.getName());
            if (wanted.equals(norm)) {
                exact.add(ing);
            }
        }
        if (!exact.isEmpty()) {
            Ingredient pick = chooseByUnit(exact, parsed.unitRaw());
            return new MatchResult(Status.RESOLVED, pick,
                    convert(parsed, pick), 1.0);
        }

        // --- ступень 2: фаззи. Берём лучшего кандидата, но НЕ применяем.
        Ingredient best = null;
        double bestScore = 0;
        for (Ingredient ing : candidates) {
            String norm = ing.getNameNorm() != null
                    ? ing.getNameNorm()
                    : IngredientPhraseParser.normalizeName(ing.getName());
            double score = similarity(wanted, norm);
            if (score > bestScore) {
                bestScore = score;
                best = ing;
            }
        }
        if (best != null && bestScore >= fuzzyThreshold) {
            // AUTO_LINKED — только узкая полоса выше порога автосвязывания.
            // isAutoApplicable() остаётся false: это предложение для админа, не состав.
            Status status = bestScore >= autoLinkThreshold
                    ? Status.AUTO_LINKED : Status.SUGGESTED;
            return new MatchResult(status, best, convert(parsed, best), bestScore);
        }

        return MatchResult.unresolved();
    }

    /** Все кандидаты выше порога, по убыванию сходства (для экрана выбора). */
    public List<MatchResult> suggest(ParsedPhrase parsed, List<Ingredient> candidates) {
        List<MatchResult> out = new ArrayList<>();
        if (parsed == null || candidates == null) return out;
        String wanted = parsed.nameNorm();
        if (wanted.isEmpty()) return out;
        for (Ingredient ing : candidates) {
            String norm = ing.getNameNorm() != null
                    ? ing.getNameNorm()
                    : IngredientPhraseParser.normalizeName(ing.getName());
            double score = similarity(wanted, norm);
            if (score >= fuzzyThreshold) {
                out.add(new MatchResult(Status.SUGGESTED, ing, convert(parsed, ing), score));
            }
        }
        out.sort(Comparator.comparingDouble(MatchResult::confidence).reversed());
        return out;
    }

    // ---------- единицы ----------

    /**
     * Из нескольких продуктов с одинаковым именем выбираем тот, чья единица
     * совпадает с единицей из рецепта (у product identity уникальна пара
     * name_norm+unit, поэтому различия только в единице).
     */
    private Ingredient chooseByUnit(List<Ingredient> sameName, String unitRaw) {
        if (sameName.size() == 1 || unitRaw == null) {
            return sameName.get(0);
        }
        UnitOfMeasure wanted = unitFromText(unitRaw);
        if (wanted != null) {
            for (Ingredient ing : sameName) {
                if (ing.getUnit() == wanted) return ing;
            }
        }
        return sameName.get(0);
    }

    /**
     * Количество → единица продукта.
     *
     * <ul>
     *   <li>единица рецепта совпадает с единицей продукта — берём как есть;</li>
     *   <li>обе переводимы в граммы — пересчитываем (500 г → 0.5 кг);</li>
     *   <li>иначе null: пересчёт неизвестен, и врать числом нельзя.</li>
     * </ul>
     */
    BigDecimal convert(ParsedPhrase parsed, Ingredient target) {
        if (parsed == null || target == null) return null;
        if (parsed.amount() == null) {
            // Нет количества (в т.ч. «соль по вкусу») — решение владельца:
            // продукт присутствует с количеством 0, а не отсутствует.
            return BigDecimal.ZERO;
        }
        UnitOfMeasure to = target.getUnit();
        if (to == null) {
            return parsed.amount();
        }

        // Явные «малые» единицы: граммы и миллилитры. В enum их нет (там KG/L),
        // но в рецептах они встречаются постоянно, поэтому пересчитываем здесь.
        String raw = parsed.unitRaw() == null
                ? null
                : parsed.unitRaw().toLowerCase(Locale.ROOT).replace(".", "").trim();
        boolean grams = raw != null && List.of("г", "гр", "грамм", "грамма", "граммов").contains(raw);
        boolean millilitres = raw != null && List.of("мл", "миллилитр", "миллилитра").contains(raw);

        if (grams) {
            // г → кг; в штуках граммы допустимы только при известном весе штуки
            if (to == UnitOfMeasure.KG) {
                return parsed.amount().divide(BigDecimal.valueOf(1000), 4, java.math.RoundingMode.HALF_UP)
                        .stripTrailingZeros();
            }
            return gramsVia(to, parsed.amount(), target.getPieceWeightG());
        }
        if (millilitres) {
            if (to == UnitOfMeasure.L) {
                return parsed.amount().divide(BigDecimal.valueOf(1000), 4, java.math.RoundingMode.HALF_UP)
                        .stripTrailingZeros();
            }
            return null;
        }

        UnitOfMeasure from = unitFromText(parsed.unitRaw());
        if (from == null) {
            return parsed.amount();
        }
        if (from == to) {
            return parsed.amount();
        }
        BigDecimal gramsFrom = parsed.amount().multiply(from.gramsPerOne(target.getPieceWeightG()));
        if (gramsFrom == null) {
            return null;
        }
        return gramsVia(to, gramsFrom, target.getPieceWeightG());
    }

    /** Граммы → целевая единица (кг/шт/уп); null, если вес штуки неизвестен. */
    private BigDecimal gramsVia(UnitOfMeasure to, BigDecimal grams, BigDecimal pieceWeightG) {
        BigDecimal per = to.gramsPerOne(pieceWeightG);
        if (per == null || per.signum() == 0) {
            return null;
        }
        return grams.divide(per, 4, java.math.RoundingMode.HALF_UP).stripTrailingZeros();
    }

    /**
     * Сходство двух названий 0..1: 1 − (расстояние Левенштейна / длина большего).
     *
     * Почему Левенштейн, а не триграммы: названия продуктов короткие («соль», «лук»),
     * и на коротких строках триграммы дают ложные срабатывания («лук» ≈ «лук-порей»
     * выглядело бы слишком похоже). Расстояние редактирования предсказуемее и
     * объяснимо владельцу в интерфейсе.
     *
     * Регистр и ё/е уже нормализованы вызывающим.
     */
    static double similarity(String a, String b) {
        if (a == null || b == null) return 0;
        if (a.equals(b)) return 1.0;
        int maxLen = Math.max(a.length(), b.length());
        if (maxLen == 0) return 1.0;
        int dist = levenshtein(a, b);
        return Math.max(0, 1.0 - (double) dist / maxLen);
    }

    private static int levenshtein(String a, String b) {
        int[] prev = new int[b.length() + 1];
        int[] cur = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) prev[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            cur[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                cur[j] = Math.min(Math.min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] t = prev; prev = cur; cur = t;
        }
        return prev[b.length()];
    }

    /** Текстовая единица рецепта → каноническая (null — не распознана). */
    public static UnitOfMeasure unitFromText(String raw) {
        if (raw == null) return null;
        String u = raw.toLowerCase(Locale.ROOT).replace(".", "").trim();
        return switch (u) {
            case "г", "гр", "грамм", "грамма", "граммов" -> null; // граммы пересчитываются отдельно
            case "кг", "килограмм", "килограмма" -> UnitOfMeasure.KG;
            case "л", "литр", "литра" -> UnitOfMeasure.L;
            case "мл", "миллилитр", "миллилитра" -> null; // мл → литры по объёму
            case "шт", "штука", "штуки", "штук", "штучек" -> UnitOfMeasure.PCS;
            case "упаковка", "упаковки", "упаковок", "уп", "пачка", "пачки", "пачек" -> UnitOfMeasure.PACK;
            default -> null;
        };
    }
}

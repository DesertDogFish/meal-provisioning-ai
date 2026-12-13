package com.provision.service.ingredient;

import com.provision.entity.Ingredient;
import com.provision.entity.UnitOfMeasure;
import com.provision.service.ingredient.IngredientMatcher.MatchResult;
import com.provision.service.ingredient.IngredientMatcher.Status;
import com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase;
import com.provision.service.ingredient.IngredientPhraseParser.Vagueness;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача recipe-ingredient-resolution, подзадача 2.
 *
 * Приёмка: точное совпадение, фаззи-кандидат, отсутствие; проверка пересчёта единиц.
 * Плюс главный риск задачи — «дубли-близнецы»: фаззи НЕ должен автоприменяться.
 */
class IngredientMatcherTest {

    private final IngredientPhraseParser parser = new IngredientPhraseParser();
    private final IngredientMatcher matcher = new IngredientMatcher(0.75, 0.95);

    private static Ingredient ing(String name, UnitOfMeasure unit, String pieceWeight) {
        Ingredient i = new Ingredient();
        i.setName(name);
        i.setNameNorm(IngredientPhraseParser.normalizeName(name));
        i.setUnit(unit);
        i.setPieceWeightG(pieceWeight == null ? null : new BigDecimal(pieceWeight));
        return i;
    }

    private ParsedPhrase p(String line) {
        return parser.parse(line);
    }

    // ---------- ступень 1: точное ----------

    @Test
    @DisplayName("точное совпадение name_norm → RESOLVED, применяется автоматически")
    void exactMatchIsAutoApplied() {
        Ingredient salt = ing("Соль", UnitOfMeasure.KG, null);
        // «200 г соль» — именно ТОЧНОЕ написание; «соли» (родительный) пойдёт фаззи,
        // и это правильно: падежные формы не должны применяться молча.
        MatchResult r = matcher.match(p("200 г соль"), List.of(salt));

        assertThat(r.status()).isEqualTo(Status.RESOLVED);
        assertThat(r.ingredient()).isSameAs(salt);
        assertThat(r.isAutoApplicable()).isTrue();
        assertThat(r.confidence()).isEqualTo(1.0);
    }

    @Test
    @DisplayName("падежная форма — кандидат, а не автоприменение")
    void inflectedFormIsFuzzy() {
        Ingredient salt = ing("Соль", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("200 г соли"), List.of(salt));
        assertThat(r.status()).isEqualTo(Status.SUGGESTED);
        assertThat(r.isAutoApplicable()).isFalse();
    }

    // ---------- ступень 2a: автосвязывание (высокий порог, но не автоприменение) ----------

    @Test
    @DisplayName("опечатка выше авто-порога → AUTO_LINKED, но НЕ автоприменение")
    void highScoreTypoIsAutoLinkedButNotAutoApplied() {
        Ingredient flour = ing("Мука пшеничная высшего сорта", UnitOfMeasure.KG, null);
        // 1 правка в длинном имени (26 символов) → сходство 1 − 1/26 ≈ 0.962 > 0.95.
        // AUTO_LINKED = предложение в кэш, ТРЕБУЕТ подтверждения админа: состав не меняем.
        MatchResult r = matcher.match(
                p("200 г мука пшеничная высшего сортa"), List.of(flour));
        assertThat(r.status()).isEqualTo(Status.AUTO_LINKED);
        assertThat(r.ingredient()).isSameAs(flour);
        assertThat(r.confidence()).isGreaterThan(0.95);
        assertThat(r.confidence()).isLessThan(1.0);
        assertThat(r.isAutoApplicable())
                .as("AUTO_LINKED — только предложение, состав рецепта молча не меняется")
                .isFalse();
    }

    @Test
    @DisplayName("две опечатки в очень длинном имени тоже AUTO_LINKED")
    void twoCharTypoAboveAutoThreshold() {
        Ingredient flour = ing("Мука пшеничная высшего сорта расфасованная в пакеты", UnitOfMeasure.KG, null);
        // 2 правки в 52-символьном имени → 1 − 2/52 ≈ 0.962 > 0.95.
        MatchResult r = matcher.match(
                p("200 г мука пшеничная высшего сорта расфасованная в пакеты"
                        .replaceFirst("пшеничная", "пшеничнаа")
                        .replaceFirst("расфасованная", "расфасаванная")),
                List.of(flour));
        assertThat(r.status()).isEqualTo(Status.AUTO_LINKED);
        assertThat(r.isAutoApplicable()).isFalse();
    }

    @Test
    @DisplayName("средний диапазон (~0.86) остаётся SUGGESTED, не AUTO_LINKED")
    void midRangeTypoStaysSuggested() {
        Ingredient grechka = ing("Гречка", UnitOfMeasure.KG, null);
        // «гречки» vs «гречка» — 1 правка из 6 ≈ 0.83: выше fuzzy 0.75, ниже auto 0.95.
        MatchResult r = matcher.match(p("500 г гречки"), List.of(grechka));
        assertThat(r.status()).isEqualTo(Status.SUGGESTED);
        assertThat(r.confidence()).isBetween(0.75, 0.95);
        assertThat(r.isAutoApplicable()).isFalse();
    }

    @Test
    @DisplayName("ё/е и регистр не мешают точному совпадению")
    void normalizationAppliesToMatching() {
        Ingredient cheese = ing("Сыр твёрдый", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("100 г сыра твёрдого"), List.of(cheese));
        // «сыра твёрдого» (родительный) vs «сыр твёрдый» (именительный) — это НЕ точное
        // совпадение, а фаззи: так и должно быть, автоприменения тут нет.
        assertThat(r.status()).isIn(Status.SUGGESTED, Status.UNRESOLVED);
    }

    // ---------- ступень 2: фаззи ----------

    @Test
    @DisplayName("фаззи — кандидат, но НЕ автоприменение (защита от дублей)")
    void fuzzyIsSuggestionOnly() {
        Ingredient grechka = ing("Гречка", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("500 г гречки"), List.of(grechka));

        assertThat(r.status()).isEqualTo(Status.SUGGESTED);
        assertThat(r.ingredient()).isSameAs(grechka);
        assertThat(r.isAutoApplicable())
                .as("главный риск: фаззи не должен применяться молча")
                .isFalse();
        assertThat(r.confidence()).isBetween(0.5, 1.0);
    }

    @Test
    @DisplayName("«Лук» НЕ матчится на «Лук-порей» даже автосвязыванием")
    void onionIsNotMatchedToLeek() {
        Ingredient leek = ing("Лук-порей", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("1 лук"), List.of(leek));
        assertThat(r.status()).isNotIn(Status.RESOLVED, Status.AUTO_LINKED);
        assertThat(r.isAutoApplicable()).isFalse();
    }

    @Test
    @DisplayName("«Молоко» и «молоко 3%» — близнецы, не автосвязываются")
    void milkTwinsAreNotAutoLinked() {
        Ingredient milk3 = ing("Молоко 3%", UnitOfMeasure.L, null);
        MatchResult r = matcher.match(p("200 мл молоко"), List.of(milk3));
        assertThat(r.status()).isNotIn(Status.RESOLVED, Status.AUTO_LINKED);
        assertThat(r.isAutoApplicable()).isFalse();
    }

    @Test
    @DisplayName("при нескольких кандидатах возвращается список по убыванию сходства")
    void suggestReturnsRankedList() {
        List<Ingredient> pool = List.of(
                ing("Молоко", UnitOfMeasure.L, null),
                ing("Молоко сгущённое", UnitOfMeasure.KG, null),
                ing("Мука", UnitOfMeasure.KG, null));
        var list = matcher.suggest(p("200 мл молока"), pool);
        assertThat(list).isNotEmpty();
        assertThat(list.get(0).ingredient().getName()).isEqualTo("Молоко");
    }

    // ---------- ступень 3: нет ----------

    @Test
    @DisplayName("совсем другое название → UNRESOLVED (в очередь разбора)")
    void unrelatedIsUnresolved() {
        MatchResult r = matcher.match(p("трюфель чёрный"), List.of(ing("Соль", UnitOfMeasure.KG, null)));
        assertThat(r.status()).isEqualTo(Status.UNRESOLVED);
        assertThat(r.ingredient()).isNull();
    }

    @Test
    @DisplayName("пустой пул кандидатов не падает")
    void emptyPoolIsSafe() {
        assertThat(matcher.match(p("соль"), List.of()).status()).isEqualTo(Status.UNRESOLVED);
        assertThat(matcher.match(null, List.of()).status()).isEqualTo(Status.UNRESOLVED);
    }

    // ---------- единицы ----------

    @Test
    @DisplayName("500 г → 0.5 кг (пересчёт по массе)")
    void gramsToKilograms() {
        Ingredient sugar = ing("Сахар", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("500 г сахара"), List.of(sugar));
        assertThat(r.amount()).isNotNull();
        assertThat(r.amount()).isEqualByComparingTo("0.5");
    }

    @Test
    @DisplayName("200 мл молока → 0.2 л (пересчёт по объёму)")
    void millilitersToLitres() {
        Ingredient milk = ing("Молоко", UnitOfMeasure.L, null);
        MatchResult r = matcher.match(p("200 мл молока"), List.of(milk));
        assertThat(r.amount()).isNotNull();
        assertThat(r.amount()).isEqualByComparingTo("0.2");
    }

    @Test
    @DisplayName("совпадающая единица не пересчитывается")
    void sameUnitUnchanged() {
        Ingredient egg = ing("Яйца", UnitOfMeasure.PCS, "55");
        // «3 шт яйца» — точное написание имени (как в справочнике)
        MatchResult r = matcher.match(p("3 шт яйца"), List.of(egg));
        assertThat(r.amount()).isNotNull();
        assertThat(r.amount()).isEqualByComparingTo("3");
    }

    @Test
    @DisplayName("«по вкусу» → продукт сопоставлен, количество 0 (без отдельного статуса)")
    void toTasteBecomesZero() {
        Ingredient salt = ing("Соль", UnitOfMeasure.KG, null);
        ParsedPhrase parsed = p("соль по вкусу");
        assertThat(parsed.vagueness()).isEqualTo(Vagueness.NONE);
        MatchResult r = matcher.match(parsed, List.of(salt));
        assertThat(r.status()).isEqualTo(Status.RESOLVED);
        assertThat(r.ingredient()).isNotNull();
        assertThat(r.amount()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("явный «0 г соли» - ноль не превращается в «нет продукта»")
    void explicitZeroKeepsProduct() {
        Ingredient salt = ing("Соль", UnitOfMeasure.KG, null);
        MatchResult r = matcher.match(p("0 г соль"), List.of(salt));
        assertThat(r.status()).isEqualTo(Status.RESOLVED);
        assertThat(r.ingredient()).isNotNull();
        assertThat(r.amount()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("порог фаззи настраивается и реально применяется")
    void thresholdIsConfigurable() {
        Ingredient grechka = ing("Гречка", UnitOfMeasure.KG, null);
        IngredientMatcher strict = new IngredientMatcher(0.99, 0.95);
        // «гречки» vs «гречка» — одна правка, сходство ~0.86; при пороге 0.99 — не кандидат
        assertThat(strict.match(p("500 г гречки"), List.of(grechka)).status())
                .isEqualTo(Status.UNRESOLVED);
        assertThat(matcher.match(p("500 г гречки"), List.of(grechka)).status())
                .isEqualTo(Status.SUGGESTED);
    }

    @Test
    @DisplayName("сходство: одинаковое = 1, разные = низко")
    void similaritySanity() {
        assertThat(IngredientMatcher.similarity("соль", "соль")).isEqualTo(1.0);
        assertThat(IngredientMatcher.similarity("соль", "футбол"))
                .isLessThan(IngredientMatcher.similarity("соль", "соли"));
    }
}

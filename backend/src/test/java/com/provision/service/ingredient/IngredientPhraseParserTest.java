package com.provision.service.ingredient;

import com.provision.service.ingredient.IngredientPhraseParser.ParsedPhrase;
import com.provision.service.ingredient.IngredientPhraseParser.Vagueness;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача recipe-ingredient-resolution, подзадача 1.
 *
 * Приёмка: разбор на ≥ 30 РЕАЛЬНЫХ строках рецептов, «соль по вкусу» → isVague, не ошибка.
 * Строки взяты из того, как люди действительно пишут в рецептах, включая капканы:
 * десятичная запятая (1,5 = полтора, а не пятнадцать), диапазоны, двусловные «ст. л».
 */
class IngredientPhraseParserTest {

    private final IngredientPhraseParser parser = new IngredientPhraseParser();

    // ---------- таблица реальных строк ----------

    private record Case(String line, String amount, String unit, String name, Vagueness vagueness) {}

    private static final List<Case> REAL_LINES = List.of(
            // точное количество + единица
            new Case("3/4 стакана сахара", "0.75", "стакана", "сахара", Vagueness.NONE),
            new Case("1.5 кг картофеля", "1.5", "кг", "картофеля", Vagueness.NONE),
            new Case("1,5 кг картофеля", "1.5", "кг", "картофеля", Vagueness.NONE),
            new Case("500 г гречки", "500", "г", "гречки", Vagueness.NONE),
            new Case("200 мл молока", "200", "мл", "молока", Vagueness.NONE),
            new Case("2 л воды", "2", "л", "воды", Vagueness.NONE),
            new Case("3 шт яиц", "3", "шт", "яиц", Vagueness.NONE),
            new Case("2 ст. л. растительного масла", "2", "ст. л", "растительного масла", Vagueness.NONE),
            new Case("1 ч. л. соли", "1", "ч. л", "соли", Vagueness.NONE),
            new Case("½ стакана риса", "0.5", "стакана", "риса", Vagueness.NONE),
            new Case("¼ чайной ложки перца", "0.25", "чайной ложки", "перца", Vagueness.NONE),
            // без единицы
            new Case("2 яйца", "2", null, "яйца", Vagueness.NONE),
            new Case("4 луковицы", "4", null, "луковицы", Vagueness.NONE),
            new Case("1 пучок петрушки", "1", "пучок", "петрушки", Vagueness.NONE),
            new Case("3 зубчика чеснока", "3", "зубчика", "чеснока", Vagueness.NONE),
            new Case("1 упаковка фарша", "1", "упаковка", "фарша", Vagueness.NONE),
            // диапазоны — берём верхнюю границу
            new Case("2-3 яйца", "3", null, "яйца", Vagueness.RANGE),
            new Case("2–3 зубчика чеснока", "3", "зубчика", "чеснока", Vagueness.RANGE),
            new Case("1,5-2 л воды", "2", "л", "воды", Vagueness.RANGE),
            // без количества
            new Case("Соль", null, null, "Соль", Vagueness.NONE),
            new Case("Масло для жарки", null, null, "Масло", Vagueness.FOR_PURPOSE),
            new Case("вода для варки", null, null, "вода", Vagueness.FOR_PURPOSE),
            // «по вкусу» больше не отдельное состояние: количество не задано,
            // матчер выставит 0, продукт остаётся в составе (решение владельца)
            new Case("соль по вкусу", null, null, "соль", Vagueness.NONE),
            new Case("Перец по вкусу", null, null, "Перец", Vagueness.NONE),
            new Case("Сахар по желанию", null, null, "Сахар", Vagueness.NONE),
            new Case("соль (по вкусу)", null, null, "соль", Vagueness.NONE),
            new Case("перец щепотка", null, "щепотка", "перец", Vagueness.NONE),
            // явный ноль — это количество, а не отсутствие продукта
            new Case("0 г соли", "0", "г", "соли", Vagueness.NONE),
            // примеси: ё, регистр, лишние пробелы
            new Case("  Помидоры   черри ", null, null, "Помидоры   черри", Vagueness.NONE),
            new Case("1 банка тушёнки", "1", "банка", "тушёнки", Vagueness.NONE),
            new Case("200 г сыра твёрдого", "200", "г", "сыра твёрдого", Vagueness.NONE),
            new Case("1 лист лавровый", "1", "лист", "лавровый", Vagueness.NONE),
            // крупные числа и границы
            new Case("0.5 кг фарша", "0.5", "кг", "фарша", Vagueness.NONE),
            new Case("1 1/2 стакана муки", "1.5", "стакана", "муки", Vagueness.NONE),
            new Case("10 г разрыхлителя", "10", "г", "разрыхлителя", Vagueness.NONE)
    );

    @Test
    @DisplayName("разбор 34 реальных строк рецептов")
    void parsesRealLines() {
        assertThat(REAL_LINES).as("приёмка требует ≥ 30 строк").hasSizeGreaterThanOrEqualTo(30);

        for (Case c : REAL_LINES) {
            ParsedPhrase p = parser.parse(c.line());
            assertThat(p.original()).isEqualTo(c.line().trim());

            if (c.amount() == null) {
                assertThat(p.amount()).as("amount для «%s»", c.line()).isNull();
            } else {
                assertThat(p.amount()).as("amount для «%s»", c.line())
                        .isNotNull()
                        .satisfies(a -> assertThat(a.compareTo(new BigDecimal(c.amount())))
                                .as("значение для «%s»: ожидалось %s, получено %s", c.line(), c.amount(), a)
                                .isEqualTo(0));
            }
            assertThat(p.unitRaw()).as("unit для «%s»", c.line()).isEqualTo(c.unit());
            assertThat(p.name()).as("name для «%s»", c.line()).as("NAME для «%s»", c.line()).isEqualTo(c.name());
            assertThat(p.vagueness()).as("vagueness для «%s»", c.line()).isEqualTo(c.vagueness());
        }
    }

    @Test
    @DisplayName("«соль по вкусу» - не отдельное состояние: продукт есть, количество не задано")
    void tasteIsNotASeparateState() {
        ParsedPhrase p = parser.parse("соль по вкусу");
        assertThat(p.vagueness()).isEqualTo(Vagueness.NONE);
        assertThat(p.isVague()).isFalse();
        assertThat(p.name()).isEqualTo("соль");
        // 0 выставляет матчер (единственный владелец пересчёта), парсер не выдумывает число
        assertThat(p.amount()).isNull();
    }

    @Test
    @DisplayName("«0 г соли» - ноль это количество, продукт назван")
    void explicitZeroIsNotMissingProduct() {
        ParsedPhrase p = parser.parse("0 г соли");
        assertThat(p.amount()).isNotNull().isEqualByComparingTo("0");
        assertThat(p.name()).isEqualTo("соли");
    }

    @Test
    @DisplayName("пустая строка не падает")
    void emptyIsSafe() {
        assertThat(parser.parse("").name()).isEmpty();
        assertThat(parser.parse(null).name()).isEmpty();
    }

    @Test
    @DisplayName("десятичная запятая: 1,5 — это полтора, а не пятнадцать")
    void decimalCommaIsNotFifteen() {
        assertThat(parser.parse("1,5 кг муки").amount()).isEqualByComparingTo("1.5");
    }

    @Test
    @DisplayName("дробь в трёх видах даёт одно значение")
    void fractionsAgree() {
        assertThat(parser.parse("3/4 стакана").amount()).isEqualByComparingTo("0.75");
        assertThat(parser.parse("¾ стакана").amount()).isEqualByComparingTo("0.75");
        assertThat(parser.parse("0,75 стакана").amount()).isEqualByComparingTo("0.75");
    }

    @Test
    @DisplayName("диапазон: храним и низ, и верх")
    void rangeKeepsBothBounds() {
        ParsedPhrase p = parser.parse("2-3 яйца");
        assertThat(p.amountLow()).isEqualByComparingTo("2");
        assertThat(p.amount()).isEqualByComparingTo("3");
        assertThat(p.vagueness()).isEqualTo(Vagueness.RANGE);
    }

    @Test
    @DisplayName("нормализация имени: ё→е, регистр, пунктуация")
    void normalizesName() {
        assertThat(IngredientPhraseParser.normalizeName("Твёрдый Сыр")).isEqualTo("твердый сыр");
        assertThat(IngredientPhraseParser.normalizeName("соль «экстра»")).isEqualTo("соль экстра");
        assertThat(IngredientPhraseParser.normalizeName("  Молоко   3%  "))
                .isEqualTo("молоко 3");
        // одна и та же сущность в разном написании → одинаковый ключ кэша
        assertThat(IngredientPhraseParser.normalizeName("ТВЁРДЫЙ сыр"))
                .isEqualTo(IngredientPhraseParser.normalizeName("твердый  сыр"));
    }

    @Test
    @DisplayName("exact по raw: если такое имя уже есть у продукта, вес не выдёргивается из названия")
    void knownRawNameKeepsWeight() {
        String raw = "Тушенка говяжья 325 г";
        String norm = IngredientPhraseParser.normalizeName(raw);

        ParsedPhrase p = parser.parse(raw, java.util.Set.of(norm));

        assertThat(p.amount()).isNull();
        assertThat(p.unitRaw()).as("«325 г» - часть имени продукта, а не единица рецепта").isNull();
        assertThat(p.name()).isEqualTo(raw);
        assertThat(p.nameNorm()).isEqualTo(norm);

        // без подсказки каталога (CSV-импорт и т.п.) поведение прежнее: хвостовая «г» уходит в единицу
        assertThat(parser.parse(raw).unitRaw()).isEqualTo("г");
    }

    @Test
    @DisplayName("parseAll пропускает пустые строки")
    void parseAllSkipsEmpty() {
        var list = parser.parseAll(List.of("2 яйца", "", "   ", "соль"));
        assertThat(list).hasSize(2);
    }
}

package com.provision.service.ingredient;

import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Задача recipe-ingredient-resolution (tasks/recipe-ingredient-resolution.md), подзадача 1.
 *
 * Разбор строки ингредиента на количество, единицу и название:
 * «3/4 стакана сахара» → {0.75, "стакан", "сахар"}, «соль по вкусу» → {null, null, "соль", vague}.
 *
 * Осмысленность правил (реальные рецепты, а не синтетика):
 * <ul>
 *   <li><b>Количество необязательно.</b> «Соль», «Масло для жарки» — норма, а не ошибка.</li>
 *   <li><b>Дроби в трёх видах:</b> «3/4», «½» (юникод), «1 1/2» (целая + дробь).</li>
 *   <li><b>Диапазоны:</b> «2-3 яйца», «2–3» (en dash), «1,5-2». Берём ВЕРХНЮЮ границу —
 *       недооценить количество хуже, чем взять продуктов чуть больше.</li>
 *   <li><b>Десятичная запятая:</b> «1,5 кг» — по-русски это 1.5, а не 15.</li>
 *   <li><b>«По вкусу»/«щепотка»</b> — помечается {@code vagueness}, а не отбрасывается:
 *       владелец решил такие строки заводить продуктом с amount=0.</li>
 * </ul>
 * Парсер НЕ ходит в БД и ничего не создаёт — чистая функция, которую легко тестировать.
 */
@Component
public class IngredientPhraseParser {

    /** Насколько «примерное» количество: NONE → предложение по умолчанию. */
    public enum Vagueness {
        /** «3/4 стакана сахара» — точное количество */
        NONE,
        /** «соль по вкусу», «перец щепотка» — количество не задаётся */
        TO_TASTE,
        /** «масло для жарки», «вода для варки» — назначение, а не количество */
        FOR_PURPOSE,
        /** «2-3 яйца» — диапазон; amount хранит верхнюю границу */
        RANGE
    }

    /**
     * Результат разбора.
     *
     * @param amount     количество (null — не задано); для диапазона — верхняя граница
     * @param amountLow  нижняя граница диапазона (null, если это не диапазон)
     * @param unitRaw    единица «как написано» («стакан», «г», «шт»); null — не указана
     * @param name       название продукта без количества и единицы
     * @param vagueness  характер количества
     * @param original   исходная строка (для экрана разбора — показываем как есть)
     */
    public record ParsedPhrase(
            BigDecimal amount,
            BigDecimal amountLow,
            String unitRaw,
            String name,
            Vagueness vagueness,
            String original
    ) {
        public boolean isVague() {
            return vagueness != Vagueness.NONE;
        }

        /** Нормализованное имя для матчинга и кэша. */
        public String nameNorm() {
            return IngredientPhraseParser.normalizeName(name);
        }
    }

    // ---------- словари ----------

    /** Юникодные дроби → значение. */
    private static final Map<Character, String> VULGAR_FRACTIONS = Map.of(
            '½', "0.5", '⅓', "0.3333", '⅔', "0.6667",
            '¼', "0.25", '¾', "0.75", '⅕', "0.2", '⅛', "0.125", '⅜', "0.375", '⅝', "0.625", '⅞', "0.875");

    /**
     * Единицы «как пишут в рецептах» → каноническое слово.
     * Нужны не для точного совпадения (это делает матчер), а чтобы отделить
     * единицу от названия продукта: «3/4 стакана сахара» → unit=стакан, name=сахар.
     */
    private static final List<String> UNITS = List.of(
            // масса
            "г", "гр", "грамм", "грамма", "граммов", "кг", "килограмм", "килограмма",
            // объём
            "мл", "миллилитр", "миллилитра", "л", "литр", "литра",
            "стакан", "стакана", "стаканов", "ст.л", "ст. л", "столовая ложка", "столовых ложек",
            "ч.л", "ч. л", "чайная ложка", "чайной ложки", "чайных ложек",
            // «столовая ложка» в родительном/винительном — самая частая форма в рецептах
            "столовой ложки", "столовых ложек",
            // «чайная ложка» отвечает на «сколько»: «¼ чайной ложки»
            "ложка", "ложки", "ложек", "щепотка", "щепотки", "горсть", "горсти",
            // штучные
            "шт", "штука", "штуки", "штук", "штучек",
            "упаковка", "упаковки", "упаковок", "уп", "пачка", "пачки", "пачек",
            "пучок", "пучка", "зубчик", "зубчика", "зубчиков",
            "банка", "банки", "банок", "плитка", "плитки",
            "лист", "листа", "листов", "кусок", "куска", "кусков"
    );

    /**
     * Маркеры «по вкусу» / примерного количества.
     *
     * ВАЖНО: здесь сознательно НЕТ {@code \b}. Проверено экспериментом: в Java
     * {@code \b} без флага UNICODE_CHARACTER_CLASS считает кириллицу не-словом,
     * поэтому {@code \bпо\s+вкусу\b} на строке «соль по вкусу» возвращает false —
     * ровно этот дефект и ловился тестом. Границы задаём явно через группы.
     */
    private static final Pattern TO_TASTE = Pattern.compile(
            "(?iu)(^|[\\s(])(по\\s+вкусу|по\\s+желанию|сколько\\s+нужно|на\\s+глаз|щепотк\\p{L}*)($|[\\s).,])");

    /** Маркеры «для жарки/варки» — назначение, а не количество. */
    /**
     * Маркеры «для жарки/варки» — назначение, а не количество.
     *
     * ВАЖНО: {@code \w} в Java НЕ покрывает кириллицу (без UNICODE_CHARACTER_CLASS),
     * поэтому здесь явный {@code \p{L}} — иначе «жарки» не матчится вообще.
     */
    private static final Pattern FOR_PURPOSE = Pattern.compile(
            "(?iu)(^|\\s)для\\s+(жарк\\p{L}*|варк\\p{L}*|смаз\\p{L}*|подач\\p{L}*|украш\\p{L}*|обжар\\p{L}*|посып\\p{L}*)(\\s|$)");

    /** Число: 3 | 3.5 | 1,5 | 3/4 | ½ */
    private static final String NUM = "(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾⅕⅛⅜⅝⅞])";
    /** Диапазон: 2-3, 2–3, 1,5-2 */
    private static final Pattern RANGE_RE = Pattern.compile(
            "^\\s*(" + NUM + ")\\s*[-–—]\\s*(" + NUM + ")\\s*(.*)$", Pattern.CASE_INSENSITIVE);
    /** Одинокое число в начале строки. */
    private static final Pattern LEADING_NUM_RE = Pattern.compile(
            "^\\s*(" + NUM + ")\\s*(.*)$", Pattern.CASE_INSENSITIVE);

    /**
     * Разобрать строку ингредиента.
     *
     * @return результат; для пустой строки вернёт name="" — вызывающий решает, пропускать или нет
     */
    public ParsedPhrase parse(String raw) {
        String original = raw == null ? "" : raw.trim();
        String text = original;
        if (text.isEmpty()) {
            return new ParsedPhrase(null, null, null, "", Vagueness.NONE, original);
        }

        // 1) «по вкусу» и «для жарки» — определяем ДО разбора числа, потому что
        //    от этого зависит статус, а число (если есть) всё равно забираем.
        boolean toTaste = TO_TASTE.matcher(text).find();
        boolean forPurpose = FOR_PURPOSE.matcher(text).find();

        // 2) количество: сначала диапазон, потом одно число
        BigDecimal amount = null;
        BigDecimal amountLow = null;
        Vagueness vagueness = toTaste ? Vagueness.TO_TASTE
                : forPurpose ? Vagueness.FOR_PURPOSE
                : Vagueness.NONE;
        String rest = text;

        Matcher range = RANGE_RE.matcher(text);
        Matcher single = LEADING_NUM_RE.matcher(text);
        if (range.matches()) {
            BigDecimal low = toNumber(range.group(1));
            BigDecimal high = toNumber(range.group(2));
            if (low != null && high != null) {
                amountLow = low;
                amount = high; // верхняя граница: лучше взять больше, чем недоложить
                rest = range.group(3);
                // диапазон важнее «по вкусу», если в строке оба маркера
                if (vagueness == Vagueness.NONE) vagueness = Vagueness.RANGE;
            }
        } else if (single.matches()) {
            BigDecimal value = toNumber(single.group(1));
            if (value != null) {
                amount = value;
                rest = single.group(2);
            }
        } else {
            // «½стакана» / «½ стакана» — юникодная дробь слитно с единицей.
            // Без этого «¼ чайной ложки» теряла и количество, и единицу.
            Matcher glued = Pattern.compile("^\\s*([½⅓⅔¼¾⅕⅛⅜⅝⅞])\\s*(.*)$").matcher(text);
            if (glued.matches()) {
                BigDecimal value = toNumber(glued.group(1));
                if (value != null) {
                    amount = value;
                    rest = glued.group(2);
                }
            }
        }

        // 3) единица — первое слово после числа, если оно из словаря единиц
        String unitRaw = null;
        String restTrim = rest.trim();
        if (!restTrim.isEmpty()) {
            // «ст. л.» / «ч. л.» — с точкой на конце тоже («2 ст. л. масла»)
            String lower = restTrim.toLowerCase(Locale.ROOT);
            for (String multi : List.of("ст. л.", "ч. л.", "ст.л.", "ч.л.", "ст. л", "ч. л", "ст.л", "ч.л")) {
                if (lower.startsWith(multi)) {
                    unitRaw = multi.replaceAll("\\.$", ""); // канонично, без хвостовой точки
                    restTrim = restTrim.substring(multi.length()).trim();
                    break;
                }
            }
            if (unitRaw == null) {
                // Двухсловные единицы: «чайной ложки», «столовая ложка».
                // Порядок важен: сначала два слова, иначе «чайной» уйдёт в название,
                // а «ложки» останется висеть в единице.
                Matcher two = Pattern.compile("^(\\p{L}+\\.?\\s+\\p{L}+\\.?)(?:\\s+(.*))?$", Pattern.DOTALL)
                        .matcher(restTrim);
                if (two.matches() && isUnit(two.group(1))) {
                    unitRaw = two.group(1).trim();
                    restTrim = (two.group(2) == null ? "" : two.group(2)).trim();
                } else {
                    Matcher word = Pattern.compile("^(\\p{L}+\\.?)(?:\\s+(.*))?$", Pattern.DOTALL).matcher(restTrim);
                    if (word.matches()) {
                        String candidate = word.group(1);
                        if (isUnit(candidate)) {
                            unitRaw = candidate;
                            restTrim = (word.group(2) == null ? "" : word.group(2)).trim();
                        }
                    } else if (isUnit(restTrim)) {
                        // строка состоит только из единицы: «2 шт»
                        unitRaw = restTrim;
                        restTrim = "";
                    }
                }
            }
        }

        // 4) Хвостовая единица: «перец щепотка», «сахар горсть». В рецептах встречается
        //    и такой порядок — единица идёт ПОСЛЕ названия. Забираем последнее слово,
        //    если перед ним остаётся непустое название.
        if (unitRaw == null && !restTrim.isEmpty()) {
            Matcher tail = Pattern.compile("^(.*?)\\s+(\\p{L}+\\.?)$", Pattern.DOTALL).matcher(restTrim);
            if (tail.matches() && isUnit(tail.group(2))) {
                unitRaw = tail.group(2);
                restTrim = tail.group(1).trim();
            }
        }

        // 5) название: что осталось. Чистим типовые хвосты-уточнения,
        //    которые не являются частью названия продукта.
        String name = cleanupName(restTrim);
        if (name.isEmpty()) {
            // вырожденный случай «3/4 стакана» без продукта — названия нет
            name = "";
        }

        return new ParsedPhrase(amount, amountLow, unitRaw, name, vagueness, original);
    }

    /** Разобрать сразу список строк (пустые и мусорные пропускаются). */
    public List<ParsedPhrase> parseAll(List<String> rawLines) {
        List<ParsedPhrase> out = new ArrayList<>();
        if (rawLines == null) return out;
        for (String line : rawLines) {
            ParsedPhrase p = parse(line);
            if (!p.name().isEmpty() || p.amount() != null) {
                out.add(p);
            }
        }
        return out;
    }

    // ---------- нормализация ----------

    /**
     * Нормализация названия для матчинга и кэша: нижний регистр, ё→е,
     * удаление пунктуации и лишних пробелов.
     * Совпадает по смыслу с {@code ingredients.name_norm} (V8) — иначе кэш
     * маппинга не находил бы свои же записи.
     */
    public static String normalizeName(String name) {
        if (name == null) return "";
        String s = name.toLowerCase(Locale.ROOT).replace('ё', 'е');
        s = s.replaceAll("[«»\"'`]", "");
        s = s.replaceAll("[^\\p{L}\\p{Nd}\\s-]", " ");
        s = s.replaceAll("\\s+", " ").trim();
        return s;
    }

    private boolean isUnit(String word) {
        String w = word.toLowerCase(Locale.ROOT).replace(".", "").trim();
        for (String u : UNITS) {
            if (u.replace(".", "").equals(w)) return true;
        }
        return false;
    }

    /** Убирает из названия хвосты-уточнения, не являющиеся продуктом. */
    private String cleanupName(String rest) {
        String s = rest.trim();
        // «сахар (по вкусу)» → «сахар»
        s = s.replaceAll("(?iu)\\s*\\((?:[^)]*по\\s+вкусу[^)]*|[^)]*для\\s+\\w+[^)]*)\\)\\s*$", "");
        // «, по вкусу» / « - для жарки»
        s = s.replaceAll("(?iu)\\s*[,–—-]\\s*(по\\s+вкусу|по\\s+желанию|для\\s+\\w+)\\s*$", "");
        // «соль по вкусу» → «соль» (маркер без запятой)
        s = s.replaceAll("(?iu)\\s+(по\\s+вкусу|по\\s+желанию)\\s*$", "");
        // «Масло для жарки» → «Масло»: назначение не часть названия продукта.
        // \p{L} вместо \w — java-\w не знает кириллицы.
        s = s.replaceAll("(?iu)\\s+для\\s+(жарк\\p{L}*|варк\\p{L}*|смаз\\p{L}*|подач\\p{L}*|украш\\p{L}*|обжар\\p{L}*|посып\\p{L}*)\\s*$", "");
        return s.trim();
    }

    /**
     * Строка → число. Поддержаны: «3», «3.5», «1,5», «3/4», «1 1/2», «½».
     *
     * @return null, если это не число
     */
    BigDecimal toNumber(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;

        // «1 1/2» — целая часть + смешанная дробь
        Matcher mixed = Pattern.compile("^(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)$").matcher(s);
        if (mixed.matches()) {
            BigDecimal whole = new BigDecimal(mixed.group(1));
            BigDecimal frac = divide(mixed.group(2), mixed.group(3));
            return frac == null ? null : whole.add(frac);
        }
        // «3/4»
        Matcher simple = Pattern.compile("^(\\d+)\\s*/\\s*(\\d+)$").matcher(s);
        if (simple.matches()) {
            return divide(simple.group(1), simple.group(2));
        }
        // «3,5» / «3.5» / «3»
        if (s.matches("\\d+(?:[.,]\\d+)?")) {
            return new BigDecimal(s.replace(',', '.'));
        }
        // юникодная дробь
        if (s.length() == 1 && VULGAR_FRACTIONS.containsKey(s.charAt(0))) {
            return new BigDecimal(VULGAR_FRACTIONS.get(s.charAt(0)));
        }
        // «½ стакана» уже отделено; здесь одиночный символ
        return null;
    }

    private BigDecimal divide(String num, String den) {
        BigDecimal d = new BigDecimal(den);
        if (d.signum() == 0) return null;
        return new BigDecimal(num).divide(d, 4, RoundingMode.HALF_UP).stripTrailingZeros();
    }
}

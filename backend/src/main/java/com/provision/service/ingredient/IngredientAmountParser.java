package com.provision.service.ingredient;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Число из строки состава: «3», «3.5», «1,5», «3/4», «1 1/2», «½».
 *
 * <p>Вынесено из {@link IngredientPhraseParser} (R8): парсер фразы отвечает за
 * единицу и название, а разбор количества — отдельная чистая обязанность.</p>
 */
final class IngredientAmountParser {

    private IngredientAmountParser() {
    }

    /** Юникодные дроби → значение. */
    private static final Map<Character, String> VULGAR_FRACTIONS = Map.of(
            '½', "0.5", '⅓', "0.3333", '⅔', "0.6667",
            '¼', "0.25", '¾', "0.75", '⅕', "0.2", '⅛', "0.125", '⅜', "0.375", '⅝', "0.625", '⅞', "0.875");

    /**
     * Строка → число. Поддержаны: «3», «3.5», «1,5», «3/4», «1 1/2», «½».
     *
     * @return null, если это не число
     */
    static BigDecimal toNumber(String raw) {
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

    private static BigDecimal divide(String num, String den) {
        BigDecimal d = new BigDecimal(den);
        if (d.signum() == 0) return null;
        return new BigDecimal(num).divide(d, 4, RoundingMode.HALF_UP).stripTrailingZeros();
    }
}

package com.provision.service;

import java.math.BigDecimal;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Разбор суффикса единицы измерения в названии позиции ЕМИСС.
 *
 * <p>Вынесено из {@link EmisUnit} (R8): здесь только распознавание текста
 * («Фарш мясной, кг» → MASS/KG), а пересчёт цены и предупреждения остаются в
 * {@code EmisUnit}. Публичный контракт — {@link EmisUnit#of(String)}.</p>
 */
final class EmisUnitParser {

    private EmisUnitParser() {
    }

    private static final Pattern SUFFIX = Pattern.compile(",\\s*([^,]+?)\\s*$");
    private static final Pattern NUM = Pattern.compile("[\\d.,]+");
    private static final Pattern MASS_KG = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*кг");
    private static final Pattern MASS_G = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*г(?:\\s*\\(\\d+\\s*мл\\))?");
    private static final Pattern VOL_ML = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*мл");
    private static final Pattern VOL_L = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*л");
    private static final Pattern AMP_ML = Pattern.compile("ампула\\s*(\\d+(?:[.,]\\d+)?)\\s*мл");
    private static final Pattern COUNT_PCS = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*шт");
    private static final Pattern COUNT_PACK = Pattern.compile(
            "(\\d+)\\s*(таблеток|таблетка|капсул|капсула|драже|пакетиков|пакетов|штук|листов|"
                    + "ампул|доз|порций|бутылок|флаконов|свечей|колес|слов)");
    // «упаковка 100 шт.», «Бумага офисная, упаковка 500 листов»: впереди СЛОВО-УПАКОВКА,
    // значит единица наблюдения ЕМИСС — сама упаковка, а цена ряда относится к ней ЦЕЛИКОМ
    // (amount=1), а не к одной салфетке/листу. Проверяется реальными ценами выгрузки 28.10.2026:
    // 6509 «Бумага офисная, упаковка 500 листов» = 423,07 ₽ (цена пачки, не листа),
    // 6506 «Бумажные столовые салфетки, упаковка 100 шт.» = 55,98 ₽ (цена упаковки).
    // Противоположный случай — «Яйца куриные, 10 шт.» (113,85 ₽ за десяток) и «Чай …
    // 25 пакетиков» (84,14 ₽ за коробку): там слово-упаковки нет, число и есть количество
    // штук в наблюдаемой единице, поэтому amount=N (см. COUNT_PCS/COUNT_PACK).
    private static final Pattern PACK_OF = Pattern.compile(
            "(?:коробок|коробка|упаковка|упаковке|пачка|банка|блок|набор|флакон|бутылка|рулон|"
                    + "ампула|комплект|пакет|лист|пара|доза|порция|штука|капсула|таблетка|драже|свеча)\\s+"
                    + "\\d+(?:[.,]\\d+)?\\s*(?:шт\\.?|штук|листов|лист|капсул|капсулы|таблеток|таблетка|"
                    + "пакетиков|пакетов|доз|порций|бутылок|флаконов|свечей|драже|ампул|колес|слов|пар)?");

    private static final Set<String> COUNT_WORDS = Set.of(
            "коробок", "упаковка", "рулон", "полис", "комплект", "пакет", "доза", "порция",
            "банка", "бутылка", "ампула", "флакон", "пара", "лист", "штука", "набор", "блок",
            "пачка", "капсула", "таблетка", "драже", "свеча");

    /** Разбор суффикса названия позиции ЕМИСС; нераспознанное — {@link EmisUnit#OTHER}. */
    static EmisUnit parse(String productName) {
        if (productName == null) {
            return EmisUnit.OTHER;
        }
        Matcher suffix = SUFFIX.matcher(productName);
        if (!suffix.find()) {
            return EmisUnit.OTHER;
        }
        String raw = suffix.group(1).trim();
        String s = raw.replaceAll("\\s+", " ").toLowerCase();
        while (s.endsWith(".")) {
            s = s.substring(0, s.length() - 1).trim();
        }

        Matcher m = MASS_KG.matcher(s);
        if (m.matches()) return new EmisUnit("MASS", decimal(m.group(1)), "KG", raw);
        if (s.equals("кг") || s.equals("килограмм")) return new EmisUnit("MASS", BigDecimal.ONE, "KG", raw);
        m = MASS_G.matcher(s);
        if (m.matches()) return new EmisUnit("MASS", decimal(m.group(1)), "G", raw);
        if (s.equals("г") || s.equals("грамм")) return new EmisUnit("MASS", BigDecimal.ONE, "G", raw);
        if (s.equals("т")) return new EmisUnit("MASS", BigDecimal.valueOf(1000), "KG", raw);

        m = VOL_ML.matcher(s);
        if (m.matches()) return new EmisUnit("VOLUME", decimal(m.group(1)), "ML", raw);
        if (s.equals("мл")) return new EmisUnit("VOLUME", BigDecimal.ONE, "ML", raw);
        m = VOL_L.matcher(s);
        if (m.matches()) return new EmisUnit("VOLUME", decimal(m.group(1)), "L", raw);
        if (s.equals("л") || s.equals("литр")) return new EmisUnit("VOLUME", BigDecimal.ONE, "L", raw);
        m = AMP_ML.matcher(s);
        if (m.matches()) return new EmisUnit("VOLUME", decimal(m.group(1)), "ML", raw);

        m = COUNT_PCS.matcher(s);
        if (m.matches()) return new EmisUnit("COUNT", decimal(m.group(1)), "PCS", raw);
        if (s.equals("шт")) return new EmisUnit("COUNT", BigDecimal.ONE, "PCS", raw);
        m = COUNT_PACK.matcher(s);
        if (m.matches()) return new EmisUnit("COUNT", decimal(m.group(1)), "PCS", raw);
        if (PACK_OF.matcher(s).matches()) return new EmisUnit("COUNT", BigDecimal.ONE, "PCS", raw);
        if (COUNT_WORDS.contains(s)) return new EmisUnit("COUNT", BigDecimal.ONE, "PCS", raw);

        return new EmisUnit("OTHER", BigDecimal.ONE, "PCS", raw);
    }

    private static BigDecimal decimal(String raw) {
        return new BigDecimal(NUM.matcher(raw).results().findFirst()
                .map(mr -> mr.group().replace(',', '.'))
                .orElse("1"));
    }
}

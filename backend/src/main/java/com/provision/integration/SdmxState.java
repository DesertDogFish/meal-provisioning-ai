package com.provision.integration;

import com.provision.exception.IntegrationUnavailableException;
import com.provision.integration.EmisSnapshot.PricePoint;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Состояние разбора SDMX (вынесено из SdmxStreamParser, R8). */
    /**
     * Состояние разбора: словари измерений, определённые по ним поля и собранные цены.
     * Логика совпадает с прежним DOM-вариантом {@code parseSdmx}.
     */
final class SdmxState {

/**
 * Сколько рядов допускается встретить ДО словарей измерений. В боевом ответе таких нет;
 * предел нужен, чтобы ответ с изменившейся структурой не съел heap буфером рядов,
 * а завершился внятной ошибкой.
 */
private static final int MAX_PENDING_SERIES = 10_000;

    private final String regionTitle;
    private final Map<String, LinkedHashMap<String, String>> codeLists = new LinkedHashMap<>();
    private final Map<String, String> codeListTitles = new HashMap<>();
    private final Map<String, List<PricePoint>> prices = new LinkedHashMap<>();
    private final List<SdmxXmlNode> pending = new ArrayList<>();

    private String productField;
    private String regionField;
    private String typeField;
    private boolean typeHasPrices;
    private String regionCode;

    SdmxState(String regionTitle) {
        this.regionTitle = regionTitle;
    }

    /** Словарь измерения: {@code CodeList/Code@value → текст}, {@code CodeList/Name → заголовок}. */
    void codeList(SdmxXmlNode node) {
        String id = node.attr("id");
        if (id == null || id.isEmpty()) {
            return;
        }
        LinkedHashMap<String, String> values = codeLists.computeIfAbsent(id, k -> new LinkedHashMap<>());
        for (SdmxXmlNode code : node.byName("Code")) {
            values.put(code.attr("value"), code.text());
        }
        String title = "";
        for (SdmxXmlNode name : node.byName("Name")) {
            title = name.text();
            break;
        }
        codeListTitles.put(id, title);
        resolveFields();
    }

    /**
     * Поля измерений определяются по заголовкам словарей: товары, ОКАТО, «виды показателя».
     * Пересчитываются после каждого словаря — к первому ряду они уже известны (CodeLists
     * в ответе портала идут до DataSet).
     */
    private void resolveFields() {
        productField = EmisValues.findFieldByTitle(codeListTitles, "товар", "продукт", "номенклатур");
        regionField = EmisValues.findFieldByTitle(codeListTitles, "окато", "территор");
        typeField = EmisValues.findFieldByTitle(codeListTitles, "виды показателя", "вид показателя");

        // «Виды показателя»: если среди значений есть цены — берём только их
        // (рядом могут лежать индексы). Если цен нет — не фильтруем.
        typeHasPrices = false;
        if (typeField != null) {
            for (var entry : codeLists.getOrDefault(typeField, new LinkedHashMap<String, String>()).entrySet()) {
                if (EmisValues.normalize(entry.getValue()).contains("цен")) {
                    typeHasPrices = true;
                    break;
                }
            }
        }
        regionCode = null;
        if (regionField != null) {
            regionCode = EmisValues.pickRegionValue(
                    codeLists.getOrDefault(regionField, new LinkedHashMap<>()), regionTitle);
        }
    }

    /** Ряд цен: фильтр по товару/типу показателя/региону, затем точки наблюдений. */
    void series(SdmxXmlNode node) {
        if (productField == null) {
            // Ряд встретился раньше словарей: запоминаем и разберём в конце (в норме не бывает).
            if (pending.size() >= MAX_PENDING_SERIES) {
                throw new IntegrationUnavailableException(
                        "ЕМИСС: в SDMX-ответе ряды идут раньше словарей измерений и их уже "
                                + pending.size() + " — структура ответа изменилась, разбор прерван");
            }
            pending.add(node);
            return;
        }
        Map<String, String> dims = new HashMap<>();
        for (SdmxXmlNode key : node.byName("SeriesKey")) {
            for (SdmxXmlNode value : key.byName("Value")) {
                String concept = value.hasAttr("concept") ? value.attr("concept") : value.attr("id");
                dims.put(concept, value.attr("value"));
            }
        }
        String product = dims.get(productField);
        if (product == null) {
            return;
        }
        if (typeField != null && typeHasPrices) {
            String typeValue = dims.get(typeField);
            String typeTitle = typeValue == null ? "" : EmisValues.normalize(
                    codeLists.getOrDefault(typeField, new LinkedHashMap<>()).getOrDefault(typeValue, ""));
            if (!typeTitle.contains("цен")) {
                return;
            }
        }
        if (regionField != null && regionCode != null) {
            String regionValue = dims.get(regionField);
            if (regionValue != null && !regionValue.equals(regionCode)) {
                return;
            }
        }
        // SDMX 1.0 (боевая форма ЕМИСС): месяц — атрибут РЯДА, год — внутри OBS.
        Integer seriesMonth = EmisValues.monthFromRuName(seriesAttribute(node, "PERIOD"));
        for (SdmxXmlNode obs : node.byName("Obs")) {
            BigDecimal price = EmisValues.parseDecimal(obsValue(obs));
            LocalDate date = obsDate(obs, seriesMonth);
            if (date == null || price == null || price.compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            prices.computeIfAbsent(product, k -> new ArrayList<>()).add(new PricePoint(date, price));
        }
    }

    EmisSnapshot finish() {
        if (productField == null) {
            throw new IntegrationUnavailableException(
                    "ЕМИСС: в SDMX-ответе не найдено измерение товаров (CodeList «Виды товаров…») "
                            + "— структура изменилась");
        }
        List<SdmxXmlNode> early = new ArrayList<>(pending);
        pending.clear();
        for (SdmxXmlNode node : early) {
            series(node);
        }
        prices.values().forEach(list -> list.sort(Comparator.comparing(PricePoint::date)));
        // Код региона (ОКАТО) берём из разобранного словаря: под ним точки ложатся в
        // emis_prices. Если измерения территорий в ответе нет — null, и EmisMirrorService
        // подставит код из конфига (integration.rosstat.region-code).
        return new EmisSnapshot(Instant.now(), regionCode,
                codeLists.getOrDefault(productField, new LinkedHashMap<>()), prices);
    }

    // ---- разбор ряда: те же правила, что и в прежнем DOM-варианте ----

    /** Значение атрибута ряда ({@code Attributes/Value}) по имени концепта. */
    private static String seriesAttribute(SdmxXmlNode series, String concept) {
        for (SdmxXmlNode attrs : series.byName("Attributes")) {
            for (SdmxXmlNode value : attrs.byName("Value")) {
                String name = value.hasAttr("concept") ? value.attr("concept") : value.attr("id");
                if (concept.equalsIgnoreCase(name)) {
                    return value.hasAttr("value") ? value.attr("value") : value.text();
                }
            }
        }
        return null;
    }

    /** Значение наблюдения: атрибут {@code value} у {@code ObsValue} либо его текст. */
    private static String obsValue(SdmxXmlNode obs) {
        for (SdmxXmlNode value : obs.byName("ObsValue")) {
            if (value.hasAttr("value")) {
                return value.attr("value");
            }
            if (!value.text().isEmpty()) {
                return value.text();
            }
        }
        return null;
    }

    /**
     * Дата наблюдения: {@code Obs/Time} + месяц ряда (боевая форма SDMX 1.0), затем
     * {@code Obs/Time} как есть, затем прежний путь SDMX 2.1
     * ({@code ObsDimension}/{@code TimePeriod}/{@code ObsKey}). Годовые ряды без месяца
     * дают 1 января.
     */
    private static LocalDate obsDate(SdmxXmlNode obs, Integer seriesMonth) {
        String time = childText(obs, "Time");
        if (time != null) {
            LocalDate parsed = EmisValues.parsePeriod(time);
            if (parsed != null) {
                if (seriesMonth != null && time.matches("\\d{4}")) {
                    return LocalDate.of(parsed.getYear(), seriesMonth, 1);
                }
                return parsed;
            }
        }
        return EmisValues.parsePeriod(obsDimension(obs));
    }

    private static String obsDimension(SdmxXmlNode obs) {
        for (SdmxXmlNode d : obs.byName("ObsDimension")) {
            if (d.hasAttr("value")) {
                return d.attr("value");
            }
            if (!d.text().isEmpty()) {
                return d.text();
            }
        }
        for (SdmxXmlNode d : obs.byName("TimePeriod")) {
            if (!d.text().isEmpty()) {
                return d.text();
            }
        }
        for (SdmxXmlNode key : obs.byName("ObsKey")) {
            for (SdmxXmlNode value : key.byName("Value")) {
                String s = value.hasAttr("value") ? value.attr("value") : value.text();
                if (s != null && s.matches("\\d{4}.*")) {
                    return s;
                }
            }
        }
        return null;
    }

    private static String childText(SdmxXmlNode parent, String localName) {
        for (SdmxXmlNode child : parent.byName(localName)) {
            if (!child.text().isEmpty()) {
                return child.text();
            }
        }
        return null;
    }
}

package com.provision.util;

import java.util.ArrayList;
import java.util.List;

/**
 * Разбор CSV для импортов (k708: вынесено из {@code RecipeImportController}, чтобы импорт
 * продуктов и рецептов читали файл ОДНИМ парсером).
 *
 * <p>Капканы, которые учтены: BOM от Excel, кавычки и удвоенные кавычки («""»), переводы
 * строк внутри ячеек, разделитель «;» (Excel по-русски) или «,» — определяется по первой
 * строке. Название «Суп, с чесноком» наивный split(',') разорвал бы на колонки.</p>
 */
public final class CsvParser {

    private CsvParser() {
    }

    /** Таблица ячеек: первый список — заголовок (если он есть в файле). */
    public static List<List<String>> split(String text) {
        String src = text == null ? "" : text;
        if (!src.isEmpty() && src.charAt(0) == '\uFEFF') src = src.substring(1);
        if (src.isBlank()) return List.of();

        String firstLine = src.split("\\r?\\n", 2)[0];
        char delim = count(firstLine, ';') > count(firstLine, ',') ? ';' : ',';

        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < src.length(); i++) {
            char ch = src.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < src.length() && src.charAt(i + 1) == '"') {
                        cell.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cell.append(ch);
                }
                continue;
            }
            if (ch == '"') {
                inQuotes = true;
            } else if (ch == delim) {
                row.add(cell.toString());
                cell.setLength(0);
            } else if (ch == '\n') {
                row.add(cell.toString());
                cell.setLength(0);
                rows.add(row);
                row = new ArrayList<>();
            } else if (ch != '\r') {
                cell.append(ch);
            }
        }
        if (cell.length() > 0 || !row.isEmpty()) {
            row.add(cell.toString());
            rows.add(row);
        }
        return rows;
    }

    /** Ячейка по индексу колонки; -1/выход за границу → null. */
    public static String cell(List<String> row, int idx) {
        return idx >= 0 && idx < row.size() ? row.get(idx) : null;
    }

    /** Индекс колонки по любому из имён без учёта регистра; -1 — колонки нет. */
    public static int column(List<String> header, String... names) {
        for (int i = 0; i < header.size(); i++) {
            String h = header.get(i) == null ? "" : header.get(i).trim();
            for (String n : names) {
                if (h.equalsIgnoreCase(n)) return i;
            }
        }
        return -1;
    }

    private static int count(String s, char c) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) == c) n++;
        }
        return n;
    }
}

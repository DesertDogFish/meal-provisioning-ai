package com.provision.controller;

import com.provision.service.importcsv.RecipeCsvImportService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Задача recipe-import-sources, подзадача 7: импорт рецептов из CSV.
 *
 * POST /api/v1/admin/recipes/import/csv — тело multipart (file) ИЛИ JSON со
 * строкой csv. Два входа не для красоты: e2e и curl удобнее с текстом, а UI —
 * с файлом; дублировать логику под них не нужно, парсинг один.
 */
@RestController
@RequestMapping("/api/v1/admin/recipes/import")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class RecipeImportController {

    private final RecipeCsvImportService importService;

    /** Загрузка файлом. */
    @PostMapping(value = "/csv", consumes = "multipart/form-data")
    public RecipeCsvImportService.ImportResult importFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "createMissing", defaultValue = "false") boolean createMissing
    ) throws IOException {
        String text = new String(file.getBytes(), StandardCharsets.UTF_8);
        return importService.importRows(parse(text), createMissing);
    }

    /** Тот же импорт текстом (curl/e2e). */
    @PostMapping(value = "/csv", consumes = "text/plain")
    public RecipeCsvImportService.ImportResult importText(
            @RequestBody String text,
            @RequestParam(value = "createMissing", defaultValue = "false") boolean createMissing
    ) {
        return importService.importRows(parse(text), createMissing);
    }

    /**
     * Разбор CSV: кавычки, экранирование «""», переводы строк внутри ячеек,
     * BOM от Excel и разделитель «;» (Excel по-русски сохраняет его).
     *
     * Те же капканы, что и в импорте продуктов (src/utils/csv.ts): название
     * «Суп, с чесноком» наивный split(',') разорвал бы на колонки.
     */
    static List<RecipeCsvImportService.Row> parse(String text) {
        List<List<String>> table = splitCsv(text);
        List<RecipeCsvImportService.Row> rows = new ArrayList<>();
        if (table.isEmpty()) return rows;

        List<String> header = table.get(0);
        int iName = col(header, "name");
        int iMeal = col(header, "mealType", "meal_type");
        int iCat = col(header, "category");
        int iMin = col(header, "cookMinutes", "cook_minutes");
        int iServ = col(header, "baseServings", "base_servings");
        int iIng = col(header, "ingredients");
        int iSteps = col(header, "steps");

        for (int r = 1; r < table.size(); r++) {
            List<String> row = table.get(r);
            if (row.stream().allMatch(c -> c == null || c.isBlank())) continue;
            rows.add(new RecipeCsvImportService.Row(
                    at(row, iName),
                    at(row, iMeal),
                    at(row, iCat),
                    toInt(at(row, iMin)),
                    toInt(at(row, iServ)),
                    at(row, iIng),
                    at(row, iSteps)
            ));
        }
        return rows;
    }

    private static String at(List<String> row, int idx) {
        return idx >= 0 && idx < row.size() ? row.get(idx) : null;
    }

    private static int col(List<String> header, String... names) {
        for (int i = 0; i < header.size(); i++) {
            String h = header.get(i) == null ? "" : header.get(i).trim();
            for (String n : names) {
                if (h.equalsIgnoreCase(n)) return i;
            }
        }
        return -1;
    }

    private static Integer toInt(String v) {
        if (v == null || v.isBlank()) return null;
        try {
            return Integer.parseInt(v.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static List<List<String>> splitCsv(String text) {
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

    private static int count(String s, char c) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) == c) n++;
        return n;
    }
}

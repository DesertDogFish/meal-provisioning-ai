package com.provision.integration.importer;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * JSON-LD импортёр рецептов (recipe-import-sources п.3).
 *
 * Берём только schema.org/Recipe из {@code <script type="application/ld+json">}.
 * Почему не «выдираем текст из вёрстки»: разметка — это контракт, который сайты
 * держат ради сниппетов в поиске. Она меняется реже вёрстки, и её разбор честнее
 * юридически (структура, а не копия текста).
 *
 * Устойчивость к реальности:
 * <ul>
 *   <li>{@code @graph}, массивы верхнего уровня, вложенные {@code @type: [..]} —
 *       все формы встречаются на живых сайтах;</li>
 *   <li>битый или отсутствующий JSON-LD — НЕ падение: возвращаем рецепт с
 *       предупреждением, вызывающий код пишет {@code import_status=failed};</li>
 *   <li>{@code recipeInstructions} бывает строкой, массивом строк,
 *       массивом HowToStep или HowToSection с вложенными шагами.</li>
 * </ul>
 *
 * ВАЖНО: проект на Jackson 3 ({@code tools.jackson}), а не на Jackson 2
 * ({@code com.fasterxml.jackson}). Первая версия этого класса использовала
 * старый пакет — контекст Spring не поднимался в бою («No qualifying bean of
 * type ObjectMapper»), хотя юнит-тесты проходили: в них JsonMapper создавался
 * руками. Поймано прогоном живого стека.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class JsonLdRecipeImporter {

    private final JsonMapper jsonMapper;

    /** Идентификатор этого импортёра в staging.source_id. */
    public static final String SOURCE_PREFIX = "jsonld:";

    /**
     * Разобрать HTML-страницу.
     *
     * @param html      тело страницы
     * @param sourceUrl адрес оригинала (для атрибуции и защиты от дублей)
     * @return рецепт; если разметки нет — {@code isUsable() == false} и причина в warnings
     */
    public ImportedRecipe fromHtml(String html, String sourceUrl) {
        List<String> warnings = new ArrayList<>();
        String host = hostOf(sourceUrl);
        String sourceId = SOURCE_PREFIX + host;

        JsonNode recipe = findRecipeNode(html, warnings);
        if (recipe == null) {
            return new ImportedRecipe(null, List.of(), null, null, null, null,
                    sourceUrl, sourceId, host, Map.of(), warnings, null);
        }

        String name = text(recipe, "name");
        if (name == null || name.isBlank()) {
            warnings.add("В разметке нет названия блюда (name)");
        }

        List<String> ingredients = stringList(recipe.get("recipeIngredient"));
        if (ingredients.isEmpty()) {
            warnings.add("В разметке нет состава (recipeIngredient)");
        }

        String steps = instructionsToText(recipe.get("recipeInstructions"), warnings);
        Integer cookMinutes = isoDurationToMinutes(recipe.get("cookTime"), warnings);
        Integer prepMinutes = isoDurationToMinutes(recipe.get("prepTime"), warnings);
        if (cookMinutes == null && prepMinutes != null) cookMinutes = prepMinutes;
        Integer servings = yieldToServings(recipe.get("recipeYield"), warnings);
        String category = firstText(recipe.get("recipeCategory"));

        Map<String, Object> raw = jsonMapper.convertValue(recipe, Map.class);

        // k694: картинка — schema.org image: строка, массив или ImageObject{url}.
        String imageUrl = imageUrl(recipe.get("image"));

        return new ImportedRecipe(name, ingredients, steps, cookMinutes, servings, category,
                sourceUrl, sourceId, host, raw, warnings, imageUrl);
    }

    /** Разобрать JSON-LD-блок целиком (без HTML) — для тестов и API-источников. */
    public ImportedRecipe fromJsonLd(String json, String sourceUrl) {
        return fromHtml("<script type=\"application/ld+json\">" + json + "</script>", sourceUrl);
    }

    /**
     * k694: ссылка на картинку из schema.org {@code image}. Поддержаны три формы,
     * которые встречаются на сайтах: строка, массив (берём первую непустую) и
     * {@code ImageObject} с {@code url}. Относительные ссылки не разворачиваем —
     * это работа потребителя (в рецепт попадает то, что отдал источник).
     */
    private static String imageUrl(JsonNode image) {
        if (image == null || image.isNull()) return null;
        if (image.isTextual()) {
            String url = image.asText("").trim();
            return url.isEmpty() ? null : url;
        }
        if (image.isArray()) {
            for (JsonNode item : image) {
                String url = imageUrl(item);
                if (url != null) return url;
            }
            return null;
        }
        if (image.isObject()) {
            return imageUrl(image.get("url"));
        }
        return null;
    }

    // ---------- поиск узла Recipe ----------

    private JsonNode findRecipeNode(String html, List<String> warnings) {
        if (html == null || html.isBlank()) {
            warnings.add("Пустая страница");
            return null;
        }
        List<String> blocks = extractLdJsonBlocks(html);
        if (blocks.isEmpty()) {
            warnings.add("На странице нет JSON-LD (script type=application/ld+json)");
            return null;
        }

        boolean parseFailed = false;
        for (String block : blocks) {
            try {
                JsonNode root = jsonMapper.readTree(block);
                JsonNode found = searchForRecipe(root, 0);
                if (found != null) return found;
            } catch (Exception e) {
                parseFailed = true;
                log.debug("Битый JSON-LD блок: {}", e.getMessage());
            }
        }
        warnings.add(parseFailed
                ? "JSON-LD найден, но не разбирается (битый JSON)"
                : "JSON-LD найден, но рецепта (@type Recipe) в нём нет");
        return null;
    }

    /** Обход @graph/массивов/вложенности — сайты кладут рецепт где угодно. */
    private JsonNode searchForRecipe(JsonNode node, int depth) {
        if (node == null || depth > 6) return null;

        if (node.isArray()) {
            for (JsonNode child : node) {
                JsonNode found = searchForRecipe(child, depth + 1);
                if (found != null) return found;
            }
            return null;
        }
        if (!node.isObject()) return null;

        if (isRecipeType(node.get("@type"))) return node;

        JsonNode graph = node.get("@graph");
        if (graph != null) {
            JsonNode found = searchForRecipe(graph, depth + 1);
            if (found != null) return found;
        }
        return null;
    }

    private boolean isRecipeType(JsonNode type) {
        if (type == null) return false;
        if (type.isTextual()) return "Recipe".equalsIgnoreCase(type.asText().trim());
        if (type.isArray()) {
            for (JsonNode t : type) {
                if (t.isTextual() && "Recipe".equalsIgnoreCase(t.asText().trim())) return true;
            }
        }
        return false;
    }

    private List<String> extractLdJsonBlocks(String html) {
        List<String> out = new ArrayList<>();
        String marker = "application/ld+json";
        int idx = 0;
        while (true) {
            int start = html.indexOf(marker, idx);
            if (start < 0) break;
            int open = html.indexOf('>', start);
            if (open < 0) break;
            int close = html.indexOf("</script>", open);
            if (close < 0) break;
            out.add(html.substring(open + 1, close).trim());
            idx = close + 9;
        }
        return out;
    }

    // ---------- нормализация полей ----------

    private String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v == null || v.isNull() ? null : v.asText();
    }

    private String firstText(JsonNode v) {
        if (v == null || v.isNull()) return null;
        if (v.isTextual()) return v.asText();
        if (v.isArray()) {
            for (JsonNode item : v) {
                if (item.isTextual() && !item.asText().isBlank()) return item.asText();
            }
        }
        return null;
    }

    private List<String> stringList(JsonNode v) {
        List<String> out = new ArrayList<>();
        if (v == null || v.isNull()) return out;
        if (v.isTextual()) {
            if (!v.asText().isBlank()) out.add(v.asText().trim());
            return out;
        }
        if (v.isArray()) {
            for (JsonNode item : v) {
                if (item.isTextual() && !item.asText().isBlank()) out.add(item.asText().trim());
                else if (item.isObject() && item.has("name")) out.add(item.get("name").asText().trim());
            }
        }
        return out;
    }

    /**
     * recipeInstructions бывает: строкой, массивом строк, массивом HowToStep
     * ({@code {text: "..."}}) или HowToSection с вложенными {@code itemListElement}.
     * Склеиваем в один текст, сохраняя порядок — у нас шаги хранятся блоком.
     */
    private String instructionsToText(JsonNode v, List<String> warnings) {
        if (v == null || v.isNull()) {
            warnings.add("В разметке нет шагов (recipeInstructions)");
            return null;
        }
        List<String> parts = new ArrayList<>();
        collectSteps(v, parts, 0);
        if (parts.isEmpty()) {
            warnings.add("Шаги есть, но пустые");
            return null;
        }
        // Нумеруем: без номеров шаги слипаются в один абзац и рецепт нечитаем.
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.size(); i++) {
            sb.append(i + 1).append(". ").append(parts.get(i));
            if (i < parts.size() - 1) sb.append('\n');
        }
        return sb.toString();
    }

    private void collectSteps(JsonNode node, List<String> out, int depth) {
        if (node == null || depth > 6) return;
        if (node.isTextual()) {
            if (!node.asText().isBlank()) out.add(node.asText().trim());
            return;
        }
        if (node.isArray()) {
            for (JsonNode item : node) collectSteps(item, out, depth + 1);
            return;
        }
        if (node.isObject()) {
            JsonNode text = node.get("text");
            if (text != null && text.isTextual() && !text.asText().isBlank()) {
                out.add(text.asText().trim());
                return;
            }
            JsonNode inner = node.get("itemListElement");
            if (inner != null) collectSteps(inner, out, depth + 1);
        }
    }

    /**
     * ISO-8601 длительность → минуты. «PT1H30M» → 90, «PT45M» → 45.
     *
     * Формат придуман не нами: так требует schema.org. Наивный parseInt здесь
     * не годится — «PT1H30M» дал бы 1.
     */
    Integer isoDurationToMinutes(JsonNode v, List<String> warnings) {
        if (v == null || v.isNull()) return null;
        String raw = v.asText().trim();
        if (raw.isEmpty()) return null;

        // Иногда сайты пишут просто «90».
        if (raw.chars().allMatch(Character::isDigit)) {
            try {
                return Integer.parseInt(raw);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }

        String s = raw.toUpperCase();
        if (!s.startsWith("P")) {
            warnings.add("Время не в ISO-8601: «" + raw + "»");
            return null;
        }
        int days = 0, hours = 0, minutes = 0;
        int num = 0;
        boolean inTime = false;
        for (char c : s.toCharArray()) {
            if (c == 'T') { inTime = true; continue; }
            if (c == 'P') continue;
            if (Character.isDigit(c)) {
                num = num * 10 + (c - '0');
                continue;
            }
            switch (c) {
                case 'D' -> days = num;
                case 'H' -> hours = num;
                case 'M' -> { if (inTime) minutes = num; }
                default -> { /* S/иное — для готовки не нужно */ }
            }
            num = 0;
        }
        int total = days * 24 * 60 + hours * 60 + minutes;
        return total > 0 ? total : null;
    }

    /**
     * recipeYield → порции. Встречается «4», «4 servings», «4 порции»,
     * «1 loaf» (не число порций, но число — принимаем и предупреждаем),
     * массив ["4", "4 порции"].
     */
    Integer yieldToServings(JsonNode v, List<String> warnings) {
        if (v == null || v.isNull()) return null;
        String raw;
        if (v.isArray()) {
            if (v.isEmpty()) return null;
            raw = v.get(0).asText();
        } else if (v.isNumber()) {
            return v.asInt();
        } else {
            raw = v.asText();
        }
        String digits = raw.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) {
            warnings.add("Порции не поняты из «" + raw + "» — принято значение по умолчанию");
            return null;
        }
        try {
            int n = Integer.parseInt(digits);
            return n > 0 && n <= 100 ? n : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String hostOf(String url) {
        if (url == null || url.isBlank()) return "unknown";
        try {
            java.net.URI uri = java.net.URI.create(url);
            return uri.getHost() == null ? "unknown" : uri.getHost();
        } catch (Exception e) {
            return "unknown";
        }
    }

    /** Для диагностики: сколько блоков JSON-LD на странице. */
    public Map<String, Object> describe(String html) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ldJsonBlocks", extractLdJsonBlocks(html == null ? "" : html).size());
        out.put("hasRecipe", findRecipeNode(html == null ? "" : html,
                new ArrayList<>()) != null);
        return out;
    }
}

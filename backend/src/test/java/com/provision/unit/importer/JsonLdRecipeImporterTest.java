package com.provision.unit.importer;

import tools.jackson.databind.json.JsonMapper;
import com.provision.integration.importer.ImportedRecipe;
import com.provision.integration.importer.JsonLdRecipeImporter;
import org.junit.jupiter.api.*;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача recipe-import-sources, подзадача 3: JSON-LD импортёр.
 *
 * Проверяем не «счастливый путь», а то, что реально встречается на сайтах:
 * @graph, массивы, HowToSection, время в ISO-8601, yield строкой, битый JSON,
 * отсутствие разметки. Каждый такой случай ломал бы импорт молча.
 */
@DisplayName("JsonLdRecipeImporter (recipe-import-sources п.3)")
class JsonLdRecipeImporterTest {

    private JsonLdRecipeImporter importer;

    @BeforeEach
    void setUp() {
        importer = new JsonLdRecipeImporter(new JsonMapper());
    }

    private String html(String jsonLd) {
        return "<html><head><script type=\"application/ld+json\">" + jsonLd + "</script></head><body></body></html>";
    }

    @Test
    @DisplayName("LD-01: простая разметка — все поля разобраны")
    void ld01_simple() {
        String json = """
                {"@context":"https://schema.org","@type":"Recipe",
                 "name":"Гречка с маслом",
                 "recipeIngredient":["150 г гречневой крупы","20 г масла сливочного"],
                 "recipeInstructions":[{"@type":"HowToStep","text":"Отварить крупу."},
                                       {"@type":"HowToStep","text":"Заправить маслом."}],
                 "cookTime":"PT25M","recipeYield":"2 порции","recipeCategory":"Завтраки"}
                """;
        ImportedRecipe r = importer.fromHtml(html(json), "https://eda.ru/recept/1");

        assertThat(r.name()).isEqualTo("Гречка с маслом");
        assertThat(r.ingredientLines()).hasSize(2);
        assertThat(r.cookMinutes()).isEqualTo(25);
        assertThat(r.baseServings()).isEqualTo(2);
        assertThat(r.category()).isEqualTo("Завтраки");
        assertThat(r.sourceName()).isEqualTo("eda.ru");
        assertThat(r.sourceId()).isEqualTo("jsonld:eda.ru");
        assertThat(r.isUsable()).isTrue();
        // шаги пронумерованы — без номеров они слипаются в один абзац
        assertThat(r.steps()).isEqualTo("1. Отварить крупу.\n2. Заправить маслом.");
    }

    @Test
    @DisplayName("LD-02: рецепт внутри @graph + массив @type")
    void ld02_graph() {
        String json = """
                {"@context":"https://schema.org","@graph":[
                  {"@type":"WebPage","name":"страница"},
                  {"@type":["Recipe","NewsArticle"],"name":"Суп в графе",
                   "recipeIngredient":["1 л воды"],"recipeInstructions":"Сварить."}
                ]}
                """;
        ImportedRecipe r = importer.fromJsonLd(json, "https://povarenok.ru/r/2");

        assertThat(r.name()).isEqualTo("Суп в графе");
        assertThat(r.steps()).isEqualTo("1. Сварить.");
        assertThat(r.cookMinutes()).isNull();
    }

    @Test
    @DisplayName("LD-03: HowToSection с вложенными шагами")
    void ld03_howToSection() {
        String json = """
                {"@type":"Recipe","name":"Сложный","recipeIngredient":["1 кг мяса"],
                 "recipeInstructions":[{"@type":"HowToSection","name":"Тесто",
                   "itemListElement":[{"@type":"HowToStep","text":"Замесить."},
                                      {"@type":"HowToStep","text":"Раскатать."}]},
                   {"@type":"HowToStep","text":"Запечь."}]}
                """;
        ImportedRecipe r = importer.fromJsonLd(json, "https://iamcook.ru/r/3");

        assertThat(r.steps()).isEqualTo("1. Замесить.\n2. Раскатать.\n3. Запечь.");
    }

    @Test
    @DisplayName("LD-04: ISO-8601 время — часы и минуты")
    void ld04_isoDuration() {
        String json = """
                {"@type":"Recipe","name":"Долгий","recipeIngredient":["1 кг"],"cookTime":"PT1H30M"}
                """;
        ImportedRecipe r = importer.fromJsonLd(json, "https://eda.ru/r/4");
        // наивный parseInt дал бы 1 — проверяем настоящий разбор
        assertThat(r.cookMinutes()).isEqualTo(90);
    }

    @Test
    @DisplayName("LD-05: только prepTime — берём его")
    void ld05_prepOnly() {
        String json = """
                {"@type":"Recipe","name":"Быстрый","recipeIngredient":["1 кг"],"prepTime":"PT10M"}
                """;
        assertThat(importer.fromJsonLd(json, "https://eda.ru/r/5").cookMinutes()).isEqualTo(10);
    }

    @Test
    @DisplayName("LD-06: битый JSON-LD → не падение, а понятная причина")
    void ld06_brokenJson() {
        String broken = "<html><script type=\"application/ld+json\">{ это не json ]</script></html>";
        ImportedRecipe r = importer.fromHtml(broken, "https://eda.ru/r/6");

        assertThat(r.isUsable()).isFalse();
        assertThat(r.warnings()).anyMatch(w -> w.contains("не разбирается"));
    }

    @Test
    @DisplayName("LD-07: разметки нет вовсе")
    void ld07_noJsonLd() {
        ImportedRecipe r = importer.fromHtml("<html><body>обычная страница</body></html>",
                "https://eda.ru/r/7");

        assertThat(r.isUsable()).isFalse();
        assertThat(r.warnings()).anyMatch(w -> w.contains("нет JSON-LD"));
    }

    @Test
    @DisplayName("LD-08: JSON-LD есть, но рецепта в нём нет")
    void ld08_noRecipe() {
        String json = html("{\"@type\":\"Organization\",\"name\":\"Сайт\"}");
        ImportedRecipe r = importer.fromHtml(json, "https://eda.ru/r/8");

        assertThat(r.isUsable()).isFalse();
        assertThat(r.warnings()).anyMatch(w -> w.contains("рецепта"));
    }

    @Test
    @DisplayName("LD-09: recipeYield массивом и «1 loaf»")
    void ld09_yieldForms() {
        String arr = "{\"@type\":\"Recipe\",\"name\":\"A\",\"recipeIngredient\":[\"1\"],\"recipeYield\":[\"4\",\"4 порции\"]}";
        assertThat(importer.fromJsonLd(arr, "https://x.ru/a").baseServings()).isEqualTo(4);

        String loaf = "{\"@type\":\"Recipe\",\"name\":\"B\",\"recipeIngredient\":[\"1\"],\"recipeYield\":\"1 loaf\"}";
        ImportedRecipe r = importer.fromJsonLd(loaf, "https://x.ru/b");
        // «1 loaf» — это число, но не порции; принимаем 1, причина в warnings
        assertThat(r.baseServings()).isEqualTo(1);
    }

    @Test
    @DisplayName("LD-10: порции не поняты → предупреждение, а не тишина")
    void ld10_yieldUnclear() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"C\",\"recipeIngredient\":[\"1\"],\"recipeYield\":\"на глаз\"}";
        ImportedRecipe r = importer.fromJsonLd(json, "https://x.ru/c");

        assertThat(r.baseServings()).isNull();
        assertThat(r.warnings()).anyMatch(w -> w.contains("Порции"));
    }

    @Test
    @DisplayName("LD-11: несколько блоков JSON-LD — рецепт во втором")
    void ld11_multipleBlocks() {
        String page = "<html>"
                + "<script type=\"application/ld+json\">{\"@type\":\"Organization\"}</script>"
                + "<script type=\"application/ld+json\">{\"@type\":\"Recipe\",\"name\":\"Второй\",\"recipeIngredient\":[\"1 кг\"]}</script>"
                + "</html>";
        assertThat(importer.fromHtml(page, "https://x.ru/d").name()).isEqualTo("Второй");
    }

    @Test
    @DisplayName("LD-12: нет recipeInstructions → предупреждение, рецепт всё равно пригоден")
    void ld12_noInstructions() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"D\",\"recipeIngredient\":[\"1 кг\"]}";
        ImportedRecipe r = importer.fromJsonLd(json, "https://x.ru/e");

        assertThat(r.isUsable()).isTrue();
        assertThat(r.steps()).isNull();
        assertThat(r.warnings()).anyMatch(w -> w.contains("шагов"));
    }

    @Test
    @DisplayName("LD-13: rawPayload сохранён для перепарсинга")
    void ld13_rawPayloadKept() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"E\",\"recipeIngredient\":[\"1 кг\"]}";
        ImportedRecipe r = importer.fromJsonLd(json, "https://x.ru/f");

        assertThat(r.rawPayload()).isNotEmpty();
        assertThat(r.rawPayload().get("name")).isEqualTo("E");
    }

    // ---------- k694: картинка ----------

    @Test
    @DisplayName("LD-14: image строкой — картинка разобрана")
    void ld14_imageString() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"F\",\"recipeIngredient\":[\"1 кг\"],"
                + "\"image\":\"https://x.ru/img/f.jpg\"}";
        assertThat(importer.fromJsonLd(json, "https://x.ru/g").imageUrl())
                .isEqualTo("https://x.ru/img/f.jpg");
    }

    @Test
    @DisplayName("LD-15: image массивом и ImageObject — берём первый url")
    void ld15_imageArrayAndObject() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"G\",\"recipeIngredient\":[\"1 кг\"],"
                + "\"image\":[{\"@type\":\"ImageObject\",\"url\":\"https://x.ru/a.jpg\"},"
                + "\"https://x.ru/b.jpg\"]}";
        assertThat(importer.fromJsonLd(json, "https://x.ru/h").imageUrl())
                .isEqualTo("https://x.ru/a.jpg");
    }

    @Test
    @DisplayName("LD-16: без image — null, импорт не падает")
    void ld16_noImage() {
        String json = "{\"@type\":\"Recipe\",\"name\":\"H\",\"recipeIngredient\":[\"1 кг\"]}";
        ImportedRecipe r = importer.fromJsonLd(json, "https://x.ru/i");
        assertThat(r.imageUrl()).isNull();
        assertThat(r.isUsable()).isTrue();
    }
}

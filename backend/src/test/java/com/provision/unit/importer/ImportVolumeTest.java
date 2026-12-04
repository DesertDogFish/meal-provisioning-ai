package com.provision.unit.importer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.integration.importer.ImportedRecipe;
import com.provision.integration.importer.JsonLdRecipeImporter;
import org.junit.jupiter.api.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача recipe-import-sources, подзадача 8: проверка конвейера на ОБЪЁМЕ.
 *
 * Пилот на 100 рецептов с реальных страниц требует сети и решений владельца
 * (белый список доменов). Здесь проверяется то, что можно проверить без сети:
 * импортёр не деградирует и не падает на объёме, а разметка одной и той же
 * формы разбирается одинаково на 1-м и 100-м рецепте.
 *
 * Это не замена пилоту. Это страховка, что к пилоту конвейер готов.
 */
@DisplayName("Импортёр на объёме 100 рецептов (п.8, подготовка пилота)")
class ImportVolumeTest {

    private JsonLdRecipeImporter importer;

    @BeforeEach
    void setUp() {
        importer = new JsonLdRecipeImporter(new ObjectMapper());
    }

    private String recipeJson(int i, String... ingredients) {
        StringBuilder list = new StringBuilder();
        for (int k = 0; k < ingredients.length; k++) {
            if (k > 0) list.append(',');
            list.append('"').append(ingredients[k]).append('"');
        }
        return "{\"@context\":\"https://schema.org\",\"@type\":\"Recipe\","
                + "\"name\":\"Блюдо №" + i + "\","
                + "\"recipeIngredient\":[" + list + "],"
                + "\"recipeInstructions\":[{\"@type\":\"HowToStep\",\"text\":\"Шаг " + i + ".\"}],"
                + "\"cookTime\":\"PT" + (10 + i % 50) + "M\","
                + "\"recipeYield\":\"" + (1 + i % 6) + " порции\"}";
    }

    @Test
    @DisplayName("VOL-01: 100 рецептов разобраны, ни одного падения")
    void vol01_hundredRecipes() {
        int ok = 0;
        List<String> problems = new ArrayList<>();
        for (int i = 1; i <= 100; i++) {
            String json = recipeJson(i, "150 г гречневой крупы", "20 г масла сливочного");
            ImportedRecipe r = importer.fromJsonLd(json, "https://eda.ru/r/" + i);
            if (!r.isUsable()) {
                problems.add(i + ": " + r.warnings());
                continue;
            }
            if (r.cookMinutes() == null) problems.add(i + ": нет времени");
            if (r.baseServings() == null) problems.add(i + ": нет порций");
            ok++;
        }
        assertThat(problems).as("проблемы разбора на объёме").isEmpty();
        assertThat(ok).isEqualTo(100);
    }

    @Test
    @DisplayName("VOL-02: одинаковые данные → одинаковый результат (детерминизм)")
    void vol02_deterministic() {
        String json = recipeJson(42, "150 г гречневой крупы", "20 г масла сливочного");
        ImportedRecipe first = importer.fromJsonLd(json, "https://eda.ru/r/42");
        ImportedRecipe second = importer.fromJsonLd(json, "https://eda.ru/r/42");

        assertThat(first.name()).isEqualTo(second.name());
        assertThat(first.ingredientLines()).isEqualTo(second.ingredientLines());
        assertThat(first.cookMinutes()).isEqualTo(second.cookMinutes());
        assertThat(first.steps()).isEqualTo(second.steps());
        assertThat(first.warnings()).isEqualTo(second.warnings());
    }

    @Test
    @DisplayName("VOL-03: смесь хороших и битых страниц — падений нет")
    void vol03_mixedQuality() {
        Random rnd = new Random(7);
        int parsed = 0, rejected = 0;

        for (int i = 0; i < 100; i++) {
            String page;
            int kind = rnd.nextInt(4);
            if (kind == 0) {
                page = "<html>без разметки</html>";
            } else if (kind == 1) {
                page = "<script type=\"application/ld+json\">{ битый json ]</script>";
            } else if (kind == 2) {
                page = "<script type=\"application/ld+json\">{\"@type\":\"Organization\"}</script>";
            } else {
                page = "<script type=\"application/ld+json\">"
                        + recipeJson(i, "100 г риса") + "</script>";
            }
            ImportedRecipe r = importer.fromHtml(page, "https://x.ru/r/" + i);
            if (r.isUsable()) parsed++;
            else {
                rejected++;
                // отказ ВСЕГДА объяснён: иначе админ не поймёт, что чинить
                assertThat(r.warnings()).isNotEmpty();
            }
        }
        assertThat(parsed + rejected).isEqualTo(100);
        assertThat(parsed).isGreaterThan(0);
        assertThat(rejected).isGreaterThan(0);
    }

    @Test
    @DisplayName("VOL-04: большой состав (30 ингредиентов) не обрезается")
    void vol04_largeIngredientList() {
        String[] many = new String[30];
        for (int i = 0; i < 30; i++) many[i] = (i + 1) + " г ингредиента " + i;

        ImportedRecipe r = importer.fromJsonLd(recipeJson(1, many), "https://x.ru/big");
        assertThat(r.ingredientLines()).hasSize(30);
    }

    @Test
    @DisplayName("VOL-05: 50 шагов пронумерованы по порядку")
    void vol05_manySteps() {
        StringBuilder steps = new StringBuilder();
        for (int i = 1; i <= 50; i++) {
            if (i > 1) steps.append(',');
            steps.append("{\"@type\":\"HowToStep\",\"text\":\"Шаг ").append(i).append(".\"}");
        }
        String json = "{\"@type\":\"Recipe\",\"name\":\"Долгий\",\"recipeIngredient\":[\"1 кг\"],"
                + "\"recipeInstructions\":[" + steps + "]}";

        ImportedRecipe r = importer.fromJsonLd(json, "https://x.ru/long");
        assertThat(r.steps()).startsWith("1. Шаг 1.").contains("50. Шаг 50.");
    }
}

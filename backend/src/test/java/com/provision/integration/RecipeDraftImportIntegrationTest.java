package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.integration.importer.PoliteFetcher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k694: {@code POST /admin/recipes/import} — черновик рецепта из JSON-LD + отчёт сопоставления.
 *
 * <p>Сеть не нужна: {@link PoliteFetcher} подменён, страница отдаётся из теста. Проверяем
 * стыки, на которых такие фичи обычно теряют данные: картинка не доезжает до рецепта,
 * несматченные строки исчезают в предупреждениях, повторный импорт качает страницу заново,
 * дубли состава валят approve.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k694: импорт рецепта по URL")
class RecipeDraftImportIntegrationTest {

    private static final String URL = "https://example-recipe.test/r/42";

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_draft"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @MockitoBean private PoliteFetcher fetcher;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k694-draft@test.com");
    }

    /** Настоящий продукт каталога — иначе тест проверял бы фейковый матчер. */
    private String catalogProductName() {
        return jdbc.queryForObject(
                "SELECT name FROM ingredients WHERE trip_id IS NULL AND unit = 'KG' "
                        + "ORDER BY id LIMIT 1", String.class);
    }

    private String page(String name, String extraJson, String... ingredientLines) {
        StringBuilder ingredients = new StringBuilder();
        for (int i = 0; i < ingredientLines.length; i++) {
            if (i > 0) ingredients.append(',');
            ingredients.append('"').append(ingredientLines[i]).append('"');
        }
        return "<html><head><script type=\"application/ld+json\">"
                + "{\"@context\":\"https://schema.org\",\"@type\":\"Recipe\","
                + "\"name\":\"" + name + "\","
                + "\"recipeIngredient\":[" + ingredients + "],"
                + "\"recipeInstructions\":[{\"@type\":\"HowToStep\",\"text\":\"Смешать.\"}],"
                + "\"recipeYield\":\"2 порции\",\"cookTime\":\"PT20M\""
                + extraJson
                + "}</script></head><body></body></html>";
    }

    private JsonNode importDraft(String url) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/recipes/import")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("url", url))))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("happy path: состав сматчен, картинка есть, шаги и источник сохранены")
    void happyPathWithImage() throws Exception {
        String product = catalogProductName();
        when(fetcher.fetch(eq(URL))).thenReturn(page("Гречка с картинкой",
                ",\"image\":\"https://example-recipe.test/img/42.jpg\"",
                "100 г " + product, "соль по вкусу"));

        JsonNode draft = importDraft(URL);

        assertThat(draft.get("status").asText()).isEqualTo("queued");
        assertThat(draft.get("stagingId").asLong()).isPositive();
        assertThat(draft.get("name").asText()).isEqualTo("Гречка с картинкой");
        assertThat(draft.get("imageUrl").asText()).isEqualTo("https://example-recipe.test/img/42.jpg");
        assertThat(draft.get("sourceUrl").asText()).isEqualTo(URL);
        assertThat(draft.get("sourceId").asText()).startsWith("jsonld:");
        assertThat(draft.get("steps").asText()).contains("Смешать");
        assertThat(draft.get("matched").size()).isGreaterThanOrEqualTo(1);
        assertThat(draft.get("matched").get(0).get("ingredientId").asLong()).isPositive();

        // Черновик лежит в тамбуре с картинкой и источником.
        long stagingId = draft.get("stagingId").asLong();
        assertThat(jdbc.queryForObject(
                "SELECT image_url FROM staging_recipes WHERE id = ?", String.class, stagingId))
                .isEqualTo("https://example-recipe.test/img/42.jpg");
    }

    @Test
    @DisplayName("без картинки: imageUrl=null, остальное работает")
    void withoutImage() throws Exception {
        when(fetcher.fetch(eq(URL))).thenReturn(page("Без картинки", "", "100 г " + catalogProductName()));

        JsonNode draft = importDraft(URL);

        assertThat(draft.get("imageUrl").isNull()).isTrue();
        assertThat(draft.get("status").asText()).isEqualTo("queued");
    }

    @Test
    @DisplayName("image как массив/ImageObject тоже распознаётся")
    void imageArrayAndObject() throws Exception {
        when(fetcher.fetch(eq(URL))).thenReturn(page("Массив картинок",
                ",\"image\":[{\"@type\":\"ImageObject\",\"url\":\"https://x.test/a.jpg\"}]",
                "100 г " + catalogProductName()));

        assertThat(importDraft(URL).get("imageUrl").asText()).isEqualTo("https://x.test/a.jpg");
    }

    @Test
    @DisplayName("несматченные строки — в очереди разбора, а не только в warnings")
    void unresolvedKeptInQueue() throws Exception {
        when(fetcher.fetch(eq(URL))).thenReturn(page("С неизвестным продуктом", "",
                "100 г " + catalogProductName(), "50 г загадочный-продукт-xyz"));

        JsonNode draft = importDraft(URL);

        assertThat(draft.get("unresolved").size()).isEqualTo(1);
        assertThat(draft.get("unresolved").get(0).get("line").asText())
                .contains("загадочный-продукт-xyz");
        assertThat(draft.get("unresolved").get(0).get("reason").asText()).isNotBlank();

        JsonNode staging = objectMapper.readTree(mockMvc.perform(
                        get("/api/v1/admin/staging/" + draft.get("stagingId").asLong())
                                .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(staging.get("suggestedIngredients").get("unresolved").size()).isEqualTo(1);
        assertThat(staging.get("imageUrl")).isNotNull();
    }

    @Test
    @DisplayName("дубль в составе объединяется в одну позицию (иначе approve упадёт на unique)")
    void duplicateIngredientLinesAreMerged() throws Exception {
        String product = catalogProductName();
        when(fetcher.fetch(eq(URL))).thenReturn(page("Дубль состава", "",
                "100 г " + product, "50 г " + product));

        JsonNode draft = importDraft(URL);

        assertThat(draft.get("matched").size()).isEqualTo(1);
        assertThat(draft.get("warnings").toString()).contains("Дубль в составе");
    }

    @Test
    @DisplayName("повторный импорт: status=duplicate, страница не качается второй раз")
    void repeatedImportIsDuplicate() throws Exception {
        when(fetcher.fetch(eq(URL))).thenReturn(page("Повтор", "", "100 г " + catalogProductName()));

        JsonNode first = importDraft(URL);
        long stagingId = first.get("stagingId").asLong();

        JsonNode second = importDraft(URL);

        assertThat(second.get("status").asText()).isEqualTo("duplicate");
        assertThat(second.get("stagingId").asLong()).isEqualTo(stagingId);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM staging_recipes WHERE source_url = ?", Long.class, URL))
                .isEqualTo(1L);
        verify(fetcher, times(1)).fetch(eq(URL));
    }

    @Test
    @DisplayName("approve переносит картинку и источник в рецепт каталога")
    void approveCopiesImageAndSource() throws Exception {
        String product = catalogProductName();
        when(fetcher.fetch(eq(URL))).thenReturn(page("В каталог", ",\"image\":\"https://x.test/b.jpg\"",
                "100 г " + product));
        JsonNode draft = importDraft(URL);
        long stagingId = draft.get("stagingId").asLong();
        long ingredientId = draft.get("matched").get(0).get("ingredientId").asLong();

        String approveBody = objectMapper.writeValueAsString(Map.of(
                "name", "В каталог", "mealType", "DINNER", "baseServings", 2,
                "instructions", "Смешать.",
                "ingredients", java.util.List.of(Map.of(
                        "ingredientId", ingredientId, "amount", 0.1))));
        mockMvc.perform(post("/api/v1/admin/staging/" + stagingId + "/approve")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(approveBody))
                .andExpect(status().isOk());

        JsonNode recipe = objectMapper.readTree(mockMvc.perform(
                        get("/api/v1/recipes/" + jdbc.queryForObject(
                                "SELECT id FROM recipes WHERE name = 'В каталог'", Long.class))
                                .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(recipe.get("imageUrl").asText()).isEqualTo("https://x.test/b.jpg");
        assertThat(recipe.get("sourceUrl").asText()).isEqualTo(URL);
    }

    @Test
    @DisplayName("не-http адрес — 400")
    void invalidUrl() throws Exception {
        mockMvc.perform(post("/api/v1/admin/recipes/import")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("url", "ftp://x"))))
                .andExpect(status().isBadRequest());
    }
}

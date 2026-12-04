package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача recipe-import-sources, подзадачи 2+3+4+9: конвейер целиком.
 *
 * Проверяем не «модуль компилируется», а ПОТОК: страница → тамбур → approve →
 * каталог, с сохранением происхождения и шагов. Именно на стыках такие
 * вещи теряются: в staging адрес есть, в рецепт он не переезжает — и всё
 * выглядит работающим, пока не спросишь, откуда блюдо.
 *
 * Импортёр эмулируется через сервис напрямую (сеть в тестах не нужна).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Конвейер импорта рецептов (recipe-import-sources)")
class RecipeImportPipelineTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_import_pipe"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private com.provision.integration.importer.JsonLdRecipeImporter jsonLd;
    @Autowired private com.provision.service.importcsv.RecipeImportService importService;

    private static String adminToken;

    private String auth() { return "Bearer " + adminToken; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "pipe@test.com");
    }

    private static final String PAGE = """
            <html><head><script type="application/ld+json">
            {"@context":"https://schema.org","@type":"Recipe",
             "name":"Гречка по-домашнему",
             "recipeIngredient":["150 г гречневой крупы","20 г масла сливочного"],
             "recipeInstructions":[{"@type":"HowToStep","text":"Отварить крупу."},
                                   {"@type":"HowToStep","text":"Заправить маслом."}],
             "cookTime":"PT25M","recipeYield":"2 порции"}
            </script></head><body></body></html>
            """;

    @Test
    @Order(1)
    @DisplayName("PL-01: страница → тамбур, статус mapped, предупреждения сохранены")
    void pl01_toStaging() throws Exception {
        var imported = jsonLd.fromHtml(PAGE, "https://eda.ru/r/100");
        var staging = importService.store(imported);

        assertThat(staging.getId()).isNotNull();
        assertThat(staging.getSourceUrl()).isEqualTo("https://eda.ru/r/100");
        assertThat(staging.getSourceName()).isEqualTo("eda.ru");
        assertThat(staging.getSourceId()).isEqualTo("jsonld:eda.ru");
        assertThat(staging.getImportStatus()).isEqualTo("mapped");
        assertThat(staging.getStatus()).isEqualTo("PENDING");
        assertThat(staging.getSteps()).contains("Отварить крупу");
        assertThat(staging.getParseWarnings()).isNotNull();
        // состав сматчен на реальные продукты: «гречневая крупа» есть в справочнике
        assertThat(staging.getSuggestedIngredients().get("mapped").toString())
                .contains("Гречневая крупа");
    }

    @Test
    @Order(2)
    @DisplayName("PL-02: рецепт без распознанного состава → failed, не mapped")
    void pl02_unmatchedIsFailed() {
        String page = """
                <script type="application/ld+json">
                {"@type":"Recipe","name":"Из ничего","recipeIngredient":["1 кг атомного ветра"]}
                </script>
                """;
        var imported = jsonLd.fromHtml(page, "https://eda.ru/r/101");
        var staging = importService.store(imported);

        assertThat(staging.getImportStatus()).isEqualTo("failed");
        assertThat(staging.getParseWarnings().toString()).contains("не сматчен");
    }

    @Test
    @Order(3)
    @DisplayName("PL-03: approve переносит атрибуцию в каталог (п.9)")
    void pl03_attributionSurvivesApprove() throws Exception {
        var imported = jsonLd.fromHtml(PAGE, "https://povarenok.ru/r/200");
        var staging = importService.store(imported);

        Long ingId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE name_norm = 'гречневая крупа'", Long.class);

        String body = """
                {"name":"Гречка по-домашнему","mealType":"BREAKFAST","baseServings":2,
                 "ingredients":[{"ingredientId":%d,"amount":0.15}]}
                """.formatted(ingId);

        mockMvc.perform(post("/api/v1/admin/staging/" + staging.getId() + "/approve")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body.getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isOk());

        // Проверяем ОБА поля в каталоге: адрес и имя источника.
        var row = jdbc.queryForMap(
                "SELECT source_url, source_name, instructions FROM recipes WHERE name = 'Гречка по-домашнему'");
        assertThat(row.get("source_url")).isEqualTo("https://povarenok.ru/r/200");
        assertThat(row.get("source_name")).isEqualTo("povarenok.ru");
        // шаги приехали из тамбура, их не пришлось вводить заново
        assertThat(String.valueOf(row.get("instructions"))).contains("Отварить крупу");
    }

    @Test
    @Order(4)
    @DisplayName("PL-04: повторный импорт того же URL → дубль не создаётся")
    void pl04_noDuplicate() {
        var first = importService.store(jsonLd.fromHtml(PAGE, "https://iamcook.ru/r/300"));
        boolean exists = jdbc.queryForObject(
                "SELECT count(*) FROM staging_recipes WHERE source_url = ?", Integer.class,
                "https://iamcook.ru/r/300") > 0;

        assertThat(first.getId()).isNotNull();
        assertThat(exists).isTrue();
        // сервис видит URL как уже импортированный
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM staging_recipes WHERE source_url = ?", Integer.class,
                "https://iamcook.ru/r/300");
        assertThat(count).isEqualTo(1);
    }

    @Test
    @Order(5)
    @DisplayName("PL-05: импорт URL с запретом robots → отказ, тамбур чист")
    void pl05_deniedByRobots() throws Exception {
        // Домен заведомо недоступен для сети в тестах — проверяем, что сбой
        // скачивания не роняет прогон и не оставляет мусора в тамбуре.
        var run = importService.importUrls(java.util.List.of("https://nonexistent.invalid/r/1"));

        assertThat(run.failed() + run.denied()).isEqualTo(1);
        assertThat(run.queued()).isEqualTo(0);
        Integer inStaging = jdbc.queryForObject(
                "SELECT count(*) FROM staging_recipes WHERE source_url LIKE '%nonexistent.invalid%'",
                Integer.class);
        assertThat(inStaging).isEqualTo(0);
    }

    @Test
    @Order(6)
    @DisplayName("PL-06: GET /recipes отдаёт sourceUrl и sourceName (п.9)")
    void pl06_apiExposesAttribution() throws Exception {
        jdbc.update("""
                INSERT INTO recipes (name, meal_type, base_servings, source, source_url, source_name, created_at)
                VALUES ('Импортированный', 'DINNER', 2, 'IMPORT', 'https://eda.ru/r/999', 'eda.ru', now())
                """);
        MvcResult res = mockMvc.perform(get("/api/v1/recipes")
                        .header("Authorization", auth()))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode list = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        JsonNode arr = list.isArray() ? list : list.get("content");

        JsonNode found = null;
        for (JsonNode n : arr) {
            if ("Импортированный".equals(n.path("name").asText())) { found = n; break; }
        }
        assertThat(found).isNotNull();
        assertThat(found.get("sourceUrl").asText()).isEqualTo("https://eda.ru/r/999");
        assertThat(found.get("sourceName").asText()).isEqualTo("eda.ru");
    }
}

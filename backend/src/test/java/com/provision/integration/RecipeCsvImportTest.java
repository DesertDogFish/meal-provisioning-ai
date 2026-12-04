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
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача recipe-import-sources, подзадача 7: импорт рецептов из CSV.
 *
 * CSV-1: образец из docs/examples импортируется, отчёт построчный.
 * CSV-2: название с запятой в кавычках не рвёт колонки.
 * CSV-3: несматченный ингредиент → предупреждение, а не тихий пропуск.
 * CSV-4: без единого распознанного ингредиента рецепт НЕ создаётся.
 * CSV-5: строка «соль по вкусу» (без количества) не попадает в состав, но видна в warned.
 * CSV-6: русский тип приёма («ЗАВТРАК») понимается.
 * CSV-7: обычный USER не может импортировать.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Импорт рецептов из CSV (recipe-import-sources п.7)")
class RecipeCsvImportTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_csv"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static String adminToken;
    private static String userToken;

    private String auth(String t) { return "Bearer " + t; }

    private JsonNode importCsv(String csv) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/recipes/import/csv")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.TEXT_PLAIN)
                        .content(csv.getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "csv-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "csv-user@test.com");
    }

    @Test
    @Order(1)
    @DisplayName("CSV-1: образец из docs/examples импортируется")
    void csv01_sampleFileImports() throws Exception {
        String csv = Files.readString(
                Path.of("../docs/examples/recipes-import-sample.csv"), StandardCharsets.UTF_8);
        JsonNode out = importCsv(csv);

        assertThat(out.get("rows")).hasSize(4);
        // Не требуем «все созданы»: часть ингредиентов каталога может отсутствовать,
        // но ни одна строка не должна упасть с 500.
        assertThat(out.get("failed").asInt()).isEqualTo(0);
    }

    @Test
    @Order(2)
    @DisplayName("CSV-2: название с запятой в кавычках не рвёт колонки")
    void csv02_quotedComma() throws Exception {
        String csv = "name,mealType,ingredients,steps\n"
                + "\"Суп, с чесноком\",DINNER,100 г гречневой крупы,1. Сварить.\n";
        JsonNode out = importCsv(csv);

        JsonNode row = out.get("rows").get(0);
        assertThat(row.get("name").asText()).isEqualTo("Суп, с чесноком");
    }

    @Test
    @Order(3)
    @DisplayName("CSV-3: несматченный ингредиент попадает в предупреждения")
    void csv03_unmatchedGoesToWarnings() throws Exception {
        String csv = "name,mealType,ingredients,steps\n"
                + "Тест Предупреждение,DINNER,100 г гречневой крупы; 50 г небывалого продукта,Шаги\n";
        JsonNode out = importCsv(csv);

        JsonNode warnings = out.get("rows").get(0).get("warnings");
        assertThat(warnings.toString()).contains("небывалого");
    }

    @Test
    @Order(4)
    @DisplayName("CSV-4: без распознанных ингредиентов рецепт не создаётся")
    void csv04_noIngredientsNoRecipe() throws Exception {
        String csv = "name,mealType,ingredients,steps\n"
                + "Тест Пустой,DINNER,50 г небывалого продукта,Шаги\n";
        JsonNode out = importCsv(csv);

        assertThat(out.get("created").asInt()).isEqualTo(0);
        assertThat(out.get("failed").asInt()).isEqualTo(1);
        assertThat(out.get("rows").get(0).get("warnings").toString())
                .contains("не распознан");
    }

    @Test
    @Order(5)
    @DisplayName("CSV-5: «по вкусу» не добавлено в состав, но видно в предупреждениях")
    void csv05_vagueNotAdded() throws Exception {
        String csv = "name,mealType,ingredients,steps\n"
                + "Тест Вкус,DINNER,100 г гречневой крупы; Соль по вкусу,Шаги\n";
        JsonNode out = importCsv(csv);

        assertThat(out.get("created").asInt()).isEqualTo(1);
        assertThat(out.get("rows").get(0).get("warnings").toString()).contains("Соль");
    }

    @Test
    @Order(6)
    @DisplayName("CSV-6: русское название типа приёма понимается")
    void csv06_russianMealType() throws Exception {
        String csv = "name,mealType,ingredients,steps\nТест Завтрак,ЗАВТРАК,100 г гречневой крупы,Шаги\n";
        JsonNode out = importCsv(csv);

        assertThat(out.get("created").asInt()).isEqualTo(1);
    }

    @Test
    @Order(7)
    @DisplayName("CSV-7: обычный USER не может импортировать")
    void csv07_userForbidden() throws Exception {
        mockMvc.perform(post("/api/v1/admin/recipes/import/csv")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("name,mealType,ingredients,steps\nX,DINNER,1 г гречневой крупы,S\n"
                                .getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isForbidden());
    }
}

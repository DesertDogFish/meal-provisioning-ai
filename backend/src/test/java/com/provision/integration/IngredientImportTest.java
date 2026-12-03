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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача product-nomenclature, подзадача 9: массовый импорт номенклатуры.
 *
 * IMP-01: валидные строки создаются, отчёт построчный.
 * IMP-02: PCS без веса отклоняется ПОСТРОЧНО, валидные строки при этом заезжают.
 * IMP-03: повторный импорт идемпотентен — дублей нет (uniq_product_identity).
 * IMP-04: без updateExisting существующий продукт пропускается, не перезаписывается.
 * IMP-05: updateExisting=true обновляет.
 * IMP-06: обычный USER не может импортировать.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Импорт номенклатуры (product-nomenclature п.9)")
class IngredientImportTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_import"));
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

    private String payload(String rowsJson, boolean updateExisting) {
        return "{\"updateExisting\":" + updateExisting + ",\"rows\":[" + rowsJson + "]}";
    }

    private String row(String name, String unit, String kcal, String pw) {
        return "{\"name\":\"" + name + "\",\"unit\":\"" + unit + "\",\"category\":\"Прочее\","
                + "\"kcalPer100g\":" + (kcal == null ? "null" : kcal) + ","
                + "\"pieceWeightG\":" + (pw == null ? "null" : pw) + "}";
    }

    private JsonNode callImport(String body) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/ingredients/import")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "imp-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "imp-user@test.com");
    }

    @Test
    @Order(1)
    @DisplayName("IMP-01: валидные строки создаются, отчёт построчный")
    void imp01_createsRows() throws Exception {
        JsonNode out = callImport(payload(
                row("Импорт-Морковь", "KG", "35", null) + "," + row("Импорт-Яйцо", "PCS", "155", "55"), false));

        assertThat(out.get("created").asInt()).isEqualTo(2);
        assertThat(out.get("failed").asInt()).isEqualTo(0);
        assertThat(out.get("rows")).hasSize(2);
        // номера строк начинаются с 2 (строка 1 — заголовок)
        assertThat(out.get("rows").get(0).get("lineNumber").asInt()).isEqualTo(2);
        assertThat(out.get("rows").get(0).get("status").asText()).isEqualTo("created");
    }

    @Test
    @Order(2)
    @DisplayName("IMP-02: PCS без веса отклоняется построчно, валидные строки заезжают")
    void imp02_partialFailureIsReported() throws Exception {
        JsonNode out = callImport(payload(
                row("Импорт-Мука", "KG", "340", null) + "," + row("Импорт-Штука без веса", "PCS", null, null), false));

        assertThat(out.get("created").asInt()).isEqualTo(1);
        assertThat(out.get("failed").asInt()).isEqualTo(1);
        JsonNode bad = out.get("rows").get(1);
        assertThat(bad.get("status").asText()).isEqualTo("failed");
        assertThat(bad.get("message").asText()).contains("вес штуки");

        // валидная строка реально создана
        Integer n = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Импорт-Мука'", Integer.class);
        assertThat(n).isEqualTo(1);
    }

    @Test
    @Order(3)
    @DisplayName("IMP-03: повторный импорт идемпотентен — дублей нет")
    void imp03_idempotent() throws Exception {
        String body = payload(row("Импорт-Повтор", "KG", "100", null), false);
        callImport(body);
        JsonNode second = callImport(body);

        assertThat(second.get("created").asInt()).isEqualTo(0);
        assertThat(second.get("skipped").asInt()).isEqualTo(1);
        Integer dupes = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name_norm = 'импорт-повтор'", Integer.class);
        assertThat(dupes).as("второй импорт не должен плодить близнецов").isEqualTo(1);
    }

    @Test
    @Order(4)
    @DisplayName("IMP-04: без updateExisting существующий продукт НЕ перезаписывается")
    void imp04_noSilentOverwrite() throws Exception {
        callImport(payload(row("Импорт-Соль", "KG", "0", null), false));
        // 777 ккал — валидное значение (в пределах 0–900), иначе строка отсеется
        // валидацией ДО проверки существования, и тест проверял бы не то.
        JsonNode second = callImport(payload(row("Импорт-Соль", "KG", "777", null), false));

        assertThat(second.get("skipped").asInt()).isEqualTo(1);
        // калорийность не перезаписана на 777
        java.math.BigDecimal kcal = jdbc.queryForObject(
                "SELECT kcal_per_100g FROM ingredients WHERE name = 'Импорт-Соль'",
                java.math.BigDecimal.class);
        assertThat(kcal).isEqualByComparingTo("0");
    }

    @Test
    @Order(5)
    @DisplayName("IMP-05: updateExisting=true обновляет существующий продукт")
    void imp05_updatesWhenAsked() throws Exception {
        callImport(payload(row("Импорт-Перец", "KG", "250", null), false));
        JsonNode second = callImport(payload(row("Импорт-Перец", "KG", "255", null), true));

        assertThat(second.get("updated").asInt()).isEqualTo(1);
        java.math.BigDecimal kcal = jdbc.queryForObject(
                "SELECT kcal_per_100g FROM ingredients WHERE name = 'Импорт-Перец'",
                java.math.BigDecimal.class);
        assertThat(kcal).isEqualByComparingTo("255");
        // и новых строк не появилось
        Integer n = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name_norm = 'импорт-перец'", Integer.class);
        assertThat(n).isEqualTo(1);
    }

    @Test
    @Order(6)
    @DisplayName("IMP-06: обычный USER не может импортировать")
    void imp06_userForbidden() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients/import")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload(row("Импорт-Чужой", "KG", "1", null), false)))
                .andExpect(status().isForbidden());
    }
}

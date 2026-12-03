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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 1.
 *
 * Правило «PCS/PACK ⇒ piece_weight_g». Без веса штуки конвертация в граммы
 * невозможна, и закупка считает неверно МОЛЧА — поэтому ввод отклоняется.
 *
 * PW-01: PCS без веса → 400 (валидация, а не 500).
 * PW-02: PACK без веса → 400.
 * PW-03: PCS с весом → 201.
 * PW-04: KG без веса → 201 (правило не должно мешать массовым единицам).
 * PW-05: вес <= 0 отклоняется.
 * PW-06: существующие продукты сида не ломаются (нет PCS/PACK без веса).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Правило PCS/PACK ⇒ piece_weight_g (product-nomenclature п.1)")
class IngredientPieceWeightTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_piece_weight"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static String adminToken;

    private String auth() { return "Bearer " + adminToken; }

    private String body(String name, String unit, String pieceWeight) {
        String pw = pieceWeight == null ? "null" : pieceWeight;
        return "{\"code\":\"" + name.replace(' ', '_') + "\",\"name\":\"" + name + "\","
                + "\"unit\":\"" + unit + "\",\"category\":\"Прочее\",\"kcalPer100g\":100,"
                + "\"pieceWeightG\":" + pw + "}";
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "pw-admin@test.com");
    }

    @Test
    @Order(1)
    @DisplayName("PW-01: PCS без веса → 400 с понятным сообщением")
    void pw01_pcsWithoutWeightRejected() throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая штука", "PCS", null)))
                .andExpect(status().isBadRequest())
                .andReturn();
        String json = res.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(json).contains("pieceWeightG");
        assertThat(json).contains("PCS");
    }

    @Test
    @Order(2)
    @DisplayName("PW-02: PACK без веса → 400")
    void pw02_packWithoutWeightRejected() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая пачка", "PACK", null)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @Order(3)
    @DisplayName("PW-03: PCS с весом → 201")
    void pw03_pcsWithWeightAccepted() throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовое яйцо", "PCS", "55")))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode j = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(j.get("pieceWeightG").decimalValue()).isEqualByComparingTo("55");
    }

    @Test
    @Order(4)
    @DisplayName("PW-04: KG без веса → 201 (правило не мешает массовым единицам)")
    void pw04_kgWithoutWeightAccepted() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая мука", "KG", null)))
                .andExpect(status().isCreated());
    }

    @Test
    @Order(5)
    @DisplayName("PW-05: вес <= 0 отклоняется")
    void pw05_zeroWeightRejected() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая нулевая штука", "PCS", "0")))
                .andExpect(status().isBadRequest());
    }

    @Test
    @Order(6)
    @DisplayName("PW-06: в базе нет PCS/PACK без веса (правило не нарушено историей)")
    void pw06_noLegacyViolations() throws Exception {
        Integer bad = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE unit IN ('PCS','PACK') "
                        + "AND (piece_weight_g IS NULL OR piece_weight_g <= 0)", Integer.class);
        assertThat(bad).as("продукты без веса штуки сломают конвертацию").isEqualTo(0);
    }

    @Test
    @Order(7)
    @DisplayName("PW-07: правка KG → PCS без веса тоже отклоняется")
    void pw07_updateRejectedToo() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая правка", "KG", null)))
                .andExpect(status().isCreated())
                .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        // Правка на PCS без веса — та же ловушка, только через другой путь.
        mockMvc.perform(put("/api/v1/admin/ingredients/" + id)
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая правка", "PCS", null)))
                .andExpect(status().isBadRequest());
    }
}

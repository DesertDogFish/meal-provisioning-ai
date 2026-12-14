package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 1.
 *
 * Правило «PCS/PACK ⇒ piece_weight_g > 0» в ProductRequest/ProductService — без
 * оговорки «при наличии ккал»: раньше CR-1 пропускал PCS/PACK с kcalPer100g = null,
 * и демо-каталог завёл такие позиции (исправлено бэкфиллом V67).
 *
 * PW-P1: POST PCS без веса (kcal = null) → 400, продукт не создан.
 * PW-P2: POST PACK без веса → 400.
 * PW-P3: POST PCS с весом → 201, вес сохранён.
 * PW-P4: POST KG без веса → 201.
 * PW-P5: PUT KG → PCS без веса → 400, единица в БД не изменилась.
 * PW-P6: PCS с весом 0 → 400.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("Правило PCS/PACK ⇒ piece_weight_g в ProductRequest (product-nomenclature п.1)")
class ProductPieceWeightTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_product_piece_weight"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String adminToken;
    private long categoryId;

    private String auth() { return "Bearer " + adminToken; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "pw-product-admin@test.com");
        categoryId = jdbc.queryForObject(
                "SELECT id FROM product_categories ORDER BY id LIMIT 1", Long.class);
    }

    private String body(String name, String unit, String pieceWeight) throws Exception {
        Map<String, Object> map = new HashMap<>();
        map.put("name", name);
        map.put("categoryId", categoryId);
        map.put("unit", unit);
        if (pieceWeight != null) {
            map.put("pieceWeightG", new BigDecimal(pieceWeight));
        }
        return objectMapper.writeValueAsString(map);
    }

    private MvcResult create(String name, String unit, String pieceWeight) throws Exception {
        return mockMvc.perform(post("/api/v1/admin/products")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(name, unit, pieceWeight)))
                .andReturn();
    }

    private long createdId(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();
    }

    @Test
    @DisplayName("PW-P1: PCS без веса и без ккал → 400 (не создан)")
    void pcsWithoutWeightAndKcalRejected() throws Exception {
        MvcResult res = create("Тестовая штука без веса", "PCS", null);

        assertThat(res.getResponse().getStatus()).isEqualTo(400);
        String json = res.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(json).contains("pieceWeightG");
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Тестовая штука без веса'", Integer.class))
                .as("отклонённый продукт не попал в БД").isZero();
    }

    @Test
    @DisplayName("PW-P2: PACK без веса → 400")
    void packWithoutWeightRejected() throws Exception {
        MvcResult res = create("Тестовая упаковка без веса", "PACK", null);

        assertThat(res.getResponse().getStatus()).isEqualTo(400);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Тестовая упаковка без веса'", Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("PW-P3: PCS с весом → 201, вес сохранён")
    void pcsWithWeightAccepted() throws Exception {
        MvcResult res = create("Тестовое яйцо продукта", "PCS", "55");

        assertThat(res.getResponse().getStatus()).isEqualTo(201);
        JsonNode product = objectMapper.readTree(
                res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(product.get("pieceWeightG").decimalValue()).isEqualByComparingTo("55");
    }

    @Test
    @DisplayName("PW-P4: KG без веса → 201")
    void kgWithoutWeightAccepted() throws Exception {
        MvcResult res = create("Тестовая мука продукта", "KG", null);

        assertThat(res.getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("PW-P5: PUT KG → PCS без веса → 400, единица не изменилась")
    void updateToPcsWithoutWeightRejected() throws Exception {
        long id = createdId(create("Тестовая правка продукта", "KG", null));

        mockMvc.perform(put("/api/v1/admin/products/" + id)
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Тестовая правка продукта", "PCS", null)))
                .andExpect(status().isBadRequest());

        assertThat(jdbc.queryForObject(
                "SELECT unit FROM ingredients WHERE id = ?", String.class, id)).isEqualTo("KG");
    }

    @Test
    @DisplayName("PW-P6: PCS с весом 0 → 400")
    void pcsWithZeroWeightRejected() throws Exception {
        MvcResult res = create("Тестовая нулевая штука продукта", "PCS", "0");

        assertThat(res.getResponse().getStatus()).isEqualTo(400);
    }
}

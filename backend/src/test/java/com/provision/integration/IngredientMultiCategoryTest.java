package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 3:
 * множественные категории продукта.
 *
 * <p>V43 создала связку {@code ingredient_categories}, но приложение её не читало:
 * API отдавал только одиночную категорию из {@code ingredients.category_id}.
 * Эти тесты проверяют, что связка согласована и что вторая категория видна
 * в ответе наравне с главной.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("Множественные категории продукта (product-nomenclature п.3)")
class IngredientMultiCategoryTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_multi_category"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static String adminToken;

    private String auth() {
        return "Bearer " + adminToken;
    }

    private long categoryId(String name) {
        Long id = jdbc.queryForObject("SELECT id FROM product_categories WHERE name = ?", Long.class, name);
        return id == null ? -1 : id;
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "mc-admin@test.com");
    }

    @Test
    @DisplayName("MC-01: после миграций у каждого продукта ровно одна primary, совпадающая с category_id")
    void everyProductHasExactlyOnePrimary() {
        Integer withoutPrimary = jdbc.queryForObject("""
                SELECT count(*) FROM ingredients i
                WHERE i.deleted_at IS NULL
                  AND (SELECT count(*) FROM ingredient_categories ic
                       WHERE ic.ingredient_id = i.id AND ic.is_primary) <> 1
                """, Integer.class);
        assertThat(withoutPrimary).as("ровно одна главная категория у продукта").isZero();

        Integer mismatched = jdbc.queryForObject("""
                SELECT count(*) FROM ingredients i
                JOIN ingredient_categories ic ON ic.ingredient_id = i.id AND ic.is_primary
                WHERE ic.category_id <> i.category_id
                """, Integer.class);
        assertThat(mismatched).as("primary пока совпадает с одиночным FK").isZero();
    }

    @Test
    @DisplayName("MC-02: продукт с двумя категориями отдаёт обе, primary остаётся главной")
    void productWithTwoCategoriesReturnsBoth() throws Exception {
        long vegetables = categoryId("Овощи и зелень");
        long meat = categoryId("Мясо");
        String body = "{\"name\":\"Тестовая морковь с двухкатегорийностью\","
                + "\"categoryId\":" + vegetables + ",\"unit\":\"KG\",\"kcalPer100g\":35}";

        MvcResult created = mockMvc.perform(post("/api/v1/admin/products")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        // Вторая категория заводится прямым INSERT: отдельного API для неё пока нет.
        jdbc.update("INSERT INTO ingredient_categories (ingredient_id, category_id, is_primary) "
                + "VALUES (?, ?, FALSE)", id, meat);

        MvcResult list = mockMvc.perform(get("/api/v1/admin/products")
                        .param("query", "Тестовая морковь с двухкатегорийностью")
                        .header("Authorization", auth()))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode content = objectMapper.readTree(list.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("content");
        assertThat(content).hasSize(1);
        JsonNode product = content.get(0);
        assertThat(product.get("categories")).hasSize(2);
        assertThat(product.get("primaryCategoryId").asLong()).isEqualTo(vegetables);
        assertThat(product.get("category").get("name").asText()).isEqualTo("Овощи и зелень");
    }

    @Test
    @DisplayName("MC-03: новый продукт сразу получает primary-строку в связке")
    void createdProductGetsPrimaryRow() throws Exception {
        long dairy = categoryId("Молочное");
        String body = "{\"name\":\"Тестовый кефир связки\",\"categoryId\":" + dairy
                + ",\"unit\":\"L\",\"kcalPer100g\":40}";

        MvcResult created = mockMvc.perform(post("/api/v1/admin/products")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        Integer primaries = jdbc.queryForObject(
                "SELECT count(*) FROM ingredient_categories WHERE ingredient_id = ? AND is_primary",
                Integer.class, id);
        assertThat(primaries).isEqualTo(1);
        Long linkedCategory = jdbc.queryForObject(
                "SELECT category_id FROM ingredient_categories WHERE ingredient_id = ? AND is_primary",
                Long.class, id);
        assertThat(linkedCategory).isEqualTo(dairy);
    }
}

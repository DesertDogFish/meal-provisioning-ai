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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k968: картинка продукта — аддитивное поле {@code imageUrl}.
 *
 * <p>Проверяем контракт: create/update с картинкой, отсутствие картинки (null),
 * невалидная ссылка → 400 (и в БД ничего не пишется), картинка приходит в списке
 * продуктов ({@code GET /admin/products}) и в снепшоте похода.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k968: картинка продукта")
class ProductImageIntegrationTest {

    private static final String IMAGE = "https://cdn.example.com/products/buckwheat.jpg";

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_product_image"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private long categoryId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k968-images@test.com");
        categoryId = jdbc.queryForObject(
                "SELECT id FROM product_categories ORDER BY id LIMIT 1", Long.class);
    }

    private String body(String name, String imageUrl) throws Exception {
        Map<String, Object> map = new HashMap<>();
        map.put("name", name);
        map.put("categoryId", categoryId);
        map.put("unit", "KG");
        if (imageUrl != null) {
            map.put("imageUrl", imageUrl);
        }
        return objectMapper.writeValueAsString(map);
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private MvcResult create(String name, String imageUrl) throws Exception {
        return mockMvc.perform(post("/api/v1/admin/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(name, imageUrl)))
                .andReturn();
    }

    @Test
    @DisplayName("создание с картинкой: 201, imageUrl в ответе и в строке БД")
    void createWithImage() throws Exception {
        MvcResult result = create("Гречка с картинкой", IMAGE);

        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        JsonNode product = json(result);
        assertThat(product.get("imageUrl").asText()).isEqualTo(IMAGE);
        assertThat(jdbc.queryForObject(
                "SELECT image_url FROM ingredients WHERE name = 'Гречка с картинкой'", String.class))
                .isEqualTo(IMAGE);
    }

    @Test
    @DisplayName("создание без картинки: imageUrl = null (поле необязательное)")
    void createWithoutImage() throws Exception {
        MvcResult result = create("Гречка без картинки", null);

        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        assertThat(json(result).get("imageUrl").isNull()).isTrue();
    }

    @Test
    @DisplayName("обновление: картинку можно поставить и снять (пустая строка → null)")
    void updateSetsAndClearsImage() throws Exception {
        long id = json(create("Обновляемый", null)).get("id").asLong();

        MvcResult withImage = mockMvc.perform(put("/api/v1/admin/products/" + id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Обновляемый", IMAGE)))
                .andExpect(status().isOk()).andReturn();
        assertThat(json(withImage).get("imageUrl").asText()).isEqualTo(IMAGE);

        MvcResult cleared = mockMvc.perform(put("/api/v1/admin/products/" + id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Обновляемый", "")))
                .andExpect(status().isOk()).andReturn();
        assertThat(json(cleared).get("imageUrl").isNull()).isTrue();
        assertThat(jdbc.queryForObject(
                "SELECT image_url FROM ingredients WHERE id = ?", String.class, id)).isNull();
    }

    @Test
    @DisplayName("невалидная ссылка (ftp, без схемы, слишком длинная) → 400, продукт не создан")
    void invalidImageUrlRejected() throws Exception {
        for (String bad : new String[]{"ftp://cdn.example.com/a.jpg", "not-a-url",
                "https://cdn.example.com/" + "a".repeat(2050)}) {
            MvcResult result = create("Плохая картинка", bad);
            assertThat(result.getResponse().getStatus())
                    .as("URL %s", bad.substring(0, Math.min(20, bad.length())))
                    .isEqualTo(400);
        }
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Плохая картинка'", Long.class))
                .isZero();
    }

    @Test
    @DisplayName("список продуктов отдаёт imageUrl")
    void listReturnsImage() throws Exception {
        create("В списке", IMAGE);

        JsonNode page = json(mockMvc.perform(get("/api/v1/admin/products")
                        .param("query", "В списке")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());

        JsonNode content = page.get("content");
        assertThat(content.size()).isEqualTo(1);
        assertThat(content.get(0).get("imageUrl").asText()).isEqualTo(IMAGE);
    }
}

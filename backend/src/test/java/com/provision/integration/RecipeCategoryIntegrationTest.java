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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k698: категории блюд как сущность — контракт API и запись рецепта.
 *
 * <p>Ключевые инварианты: {@code GET /recipe-categories} отдаёт справочник;
 * сохранение рецепта принимает {@code categoryId} (главнее строки) и легаси-строку
 * {@code category} (ищется без учёта регистра — «Выпечка» и «ВЫПЕЧКА» дают одну
 * категорию); ответ по-прежнему содержит легаси-поле {@code category} и добавляет
 * {@code categoryId}/{@code categoryName}; фильтр каталога работает по id и по строке.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k698: GET /recipe-categories и рецепт с категорией")
class RecipeCategoryIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_categories_api"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private Long ingredientId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k698-categories@test.com");
        ingredientId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 1", Long.class);
    }

    private String recipeBody(String name, String categoryJson, Long categoryId) {
        return "{"
                + "\"name\":\"" + name + "\","
                + "\"mealType\":\"DINNER\","
                + (categoryJson == null ? "" : "\"category\":\"" + categoryJson + "\",")
                + (categoryId == null ? "" : "\"categoryId\":" + categoryId + ",")
                + "\"cookMinutes\":10,\"baseServings\":2,"
                + "\"ingredients\":[{\"ingredientId\":" + ingredientId + ",\"amount\":100}]"
                + "}";
    }

    private JsonNode createRecipe(String bodyJson) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bodyJson))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode getJson(String url) throws Exception {
        MvcResult result = mockMvc.perform(get(url)
                        .header("Authorization", "Bearer " + token)
                        .with(MockMvcUtf8PostProcessor.utf8Query()))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private long categoryIdByName(String name) {
        return jdbc.queryForObject(
                "SELECT id FROM recipe_categories WHERE lower(name) = lower(?)", Long.class, name);
    }

    @Test
    @DisplayName("GET /recipe-categories: 7 категорий из миграции, поля id/name/slug/sortOrder/imageUrl/dishCount")
    void listCategories() throws Exception {
        JsonNode body = getJson("/api/v1/recipe-categories");
        assertThat(body.isArray()).isTrue();
        assertThat(body.size()).isEqualTo(7);
        for (JsonNode category : body) {
            assertThat(category.get("id").asLong()).isPositive();
            assertThat(category.get("name").asText()).isNotBlank();
            assertThat(category.get("slug").asText())
                    .isEqualTo(category.get("name").asText().toLowerCase());
            // k1691: imageId — зарезервирован под media_assets, по-прежнему null.
            assertThat(category.has("imageId")).isTrue();
            assertThat(category.get("imageId").isNull()).isTrue();
            // imageUrl — картинки в сиде нет: null, клиент рисует fallback.
            assertThat(category.has("imageUrl")).isTrue();
            assertThat(category.get("imageUrl").isNull()).isTrue();
            assertThat(category.get("dishCount").isNumber()).isTrue();
            assertThat(category.get("dishCount").asLong()).isNotNegative();
            assertThat(category.get("sortOrder").asInt()).isPositive();
        }
    }

    @Test
    @DisplayName("k1691: dishCount — число глобальных блюд категории; imageUrl отдаётся из БД")
    void categoryImageUrlAndDishCount() throws Exception {
        long soups = categoryIdByName("СУПЫ");
        JsonNode created = createRecipe(recipeBody("k1691 Счётчик суп", "СУПЫ", null));
        createRecipe(recipeBody("k1691 Счётчик каша", "КАШИ", null));

        // imageUrl: NULL в сиде, после записи в БД — отдаётся как есть.
        jdbc.update("UPDATE recipe_categories SET image_url = ? WHERE id = ?",
                "https://cdn.example.com/categories/soups.jpg", soups);

        JsonNode body = getJson("/api/v1/recipe-categories");
        JsonNode soupsDto = null;
        for (JsonNode category : body) {
            if (category.get("id").asLong() == soups) {
                soupsDto = category;
            }
            // эталон счётчика — прямой COUNT по БД, а не константа сида.
            long expected = jdbc.queryForObject(
                    "SELECT count(*) FROM recipes WHERE category_id = ? AND trip_id IS NULL "
                            + "AND deleted_at IS NULL", Long.class, category.get("id").asLong());
            assertThat(category.get("dishCount").asLong())
                    .as("dishCount категории " + category.get("name").asText())
                    .isEqualTo(expected);
        }
        assertThat(soupsDto).as("СУПЫ в справочнике").isNotNull();
        assertThat(soupsDto.get("dishCount").asLong()).isPositive();
        assertThat(soupsDto.get("imageUrl").asText())
                .isEqualTo("https://cdn.example.com/categories/soups.jpg");
        // imageId не трогаем: остаётся null (media_assets — отдельная задача).
        assertThat(soupsDto.get("imageId").isNull()).isTrue();

        // soft-delete блюда выводит его из счётчика (иначе плитка обещает блюдо, которого нет).
        jdbc.update("UPDATE recipes SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?",
                created.get("id").asLong());
        JsonNode after = getJson("/api/v1/recipe-categories");
        for (JsonNode category : after) {
            if (category.get("id").asLong() == soups) {
                assertThat(category.get("dishCount").asLong())
                        .as("soft-deleted блюдо не считается")
                        .isEqualTo(soupsDto.get("dishCount").asLong() - 1);
            }
        }
    }

    @Test
    @DisplayName("рецепт со строковой категорией другого регистра ➜ та же запись, ответ с categoryId")
    void legacyStringCategoryIsCaseInsensitive() throws Exception {
        long before = jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class);

        JsonNode created = createRecipe(recipeBody("k698 Выпечка", "Выпечка", null));

        long vypechkaId = categoryIdByName("ВЫПЕЧКА");
        assertThat(created.get("categoryId").asLong()).isEqualTo(vypechkaId);
        assertThat(created.get("category").asText()).isEqualTo("ВЫПЕЧКА");      // легаси-алиас
        assertThat(created.get("categoryName").asText()).isEqualTo("ВЫПЕЧКА");

        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class))
                .as("новая категория не завелась").isEqualTo(before);
        assertThat(jdbc.queryForObject(
                "SELECT category_id FROM recipes WHERE id = ?", Long.class,
                created.get("id").asLong())).isEqualTo(vypechkaId);
        assertThat(jdbc.queryForObject(
                "SELECT category FROM recipes WHERE id = ?", String.class,
                created.get("id").asLong())).isEqualTo("ВЫПЕЧКА");
    }

    @Test
    @DisplayName("categoryId главнее строки: рецепт уходит в СУПЫ, а не в КАШИ")
    void categoryIdWinsOverString() throws Exception {
        long soups = categoryIdByName("СУПЫ");
        JsonNode created = createRecipe(recipeBody("k698 Суп", "КАШИ", soups));

        assertThat(created.get("categoryId").asLong()).isEqualTo(soups);
        assertThat(created.get("category").asText()).isEqualTo("СУПЫ");
        assertThat(jdbc.queryForObject(
                "SELECT category_id FROM recipes WHERE id = ?", Long.class,
                created.get("id").asLong())).isEqualTo(soups);
    }

    @Test
    @DisplayName("неизвестный categoryId ➜ 404, рецепт не создан")
    void unknownCategoryIdIs404() throws Exception {
        long before = jdbc.queryForObject("SELECT count(*) FROM recipes", Long.class);
        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeBody("k698 Нет категории", null, 999_999L)))
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipes", Long.class)).isEqualTo(before);
    }

    @Test
    @DisplayName("новая категория создаётся один раз: «Десерты» и «десерты» — одна запись")
    void newCategoryCreatedOnceCaseInsensitive() throws Exception {
        long before = jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class);

        JsonNode first = createRecipe(recipeBody("k698 Десерт 1", "Десерты", null));
        JsonNode second = createRecipe(recipeBody("k698 Десерт 2", "десерты", null));

        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class))
                .isEqualTo(before + 1);
        assertThat(second.get("categoryId").asLong()).isEqualTo(first.get("categoryId").asLong());
        assertThat(second.get("category").asText())
                .as("каноническое написание — у первой записи").isEqualTo("Десерты");
        assertThat(jdbc.queryForObject(
                "SELECT slug FROM recipe_categories WHERE lower(name) = lower('Десерты')", String.class))
                .isEqualTo("десерты");
    }

    @Test
    @DisplayName("PUT меняет категорию по categoryId и держит легаси-строку в синхроне")
    void updateRecipeCategory() throws Exception {
        JsonNode created = createRecipe(recipeBody("k698 Правка категории", "КАШИ", null));
        long recipeId = created.get("id").asLong();
        long soups = categoryIdByName("СУПЫ");

        MvcResult result = mockMvc.perform(put("/api/v1/admin/recipes/" + recipeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeBody("k698 Правка категории", "КАШИ", soups)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode updated = objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));

        assertThat(updated.get("categoryId").asLong()).isEqualTo(soups);
        assertThat(updated.get("category").asText()).isEqualTo("СУПЫ");
        assertThat(jdbc.queryForObject(
                "SELECT category FROM recipes WHERE id = ?", String.class, recipeId))
                .isEqualTo("СУПЫ");
    }

    @Test
    @DisplayName("фильтр каталога по categoryId и по легаси-строке дают тот же результат")
    void recipesFilterByCategoryId() throws Exception {
        long soups = categoryIdByName("СУПЫ");
        JsonNode created = createRecipe(recipeBody("k698 Фильтр суп", "СУПЫ", null));
        createRecipe(recipeBody("k698 Фильтр каша", "КАШИ", null));

        JsonNode byId = getJson("/api/v1/recipes?categoryId=" + soups);
        assertThat(byId.isArray()).isTrue();
        assertThat(byId.size()).isPositive();
        boolean found = false;
        for (JsonNode recipe : byId) {
            assertThat(recipe.get("categoryId").asLong()).isEqualTo(soups);
            if (recipe.get("id").asLong() == created.get("id").asLong()) {
                found = true;
            }
        }
        assertThat(found).as("созданный суп в фильтре по categoryId").isTrue();

        // Кириллица в query — как в CatalogIntegrationTest: MockMvcUtf8PostProcessor
        // декодирует строку запроса как UTF-8 (URLEncoder давал двойное кодирование).
        JsonNode byString = getJson("/api/v1/recipes?category=СУПЫ");
        assertThat(byString.size()).isEqualTo(byId.size());

        JsonNode paged = getJson("/api/v1/recipes?page=0&size=5&categoryId=" + soups);
        assertThat(paged.get("content").size()).isPositive();
        for (JsonNode recipe : paged.get("content")) {
            assertThat(recipe.get("categoryId").asLong()).isEqualTo(soups);
        }
    }

    @Test
    @DisplayName("старый клиент без категории: оба поля null, рецепт создаётся")
    void recipeWithoutCategory() throws Exception {
        JsonNode created = createRecipe(recipeBody("k698 Без категории", null, null));
        assertThat(created.get("category").isNull()).isTrue();
        assertThat(created.get("categoryId").isNull()).isTrue();
        assertThat(created.get("categoryName").isNull()).isTrue();
    }

    @Test
    @DisplayName("k1692: категория с хвостовым пробелом не заводит дубль (ключ БД, не Java)")
    void trailingSpaceCategoryIsNotDuplicated() throws Exception {
        long before = jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class);
        long vypechkaId = categoryIdByName("ВЫПЕЧКА");

        JsonNode created = createRecipe(recipeBody("k1692 Пробел", "ВЫПЕЧКА ", null));

        assertThat(created.get("categoryId").asLong()).isEqualTo(vypechkaId);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class))
                .as("категория с пробелом не завелась").isEqualTo(before);
    }

    @Test
    @DisplayName("k1692: PUT строкой другого регистра переносит рецепт, дубль не появляется")
    void updateWithDifferentCaseReusesCategory() throws Exception {
        JsonNode created = createRecipe(recipeBody("k1692 Правка регистра", "КАШИ", null));
        long recipeId = created.get("id").asLong();
        long before = jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class);

        MvcResult result = mockMvc.perform(put("/api/v1/admin/recipes/" + recipeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(recipeBody("k1692 Правка регистра", "супы", null)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode updated = objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));

        assertThat(updated.get("categoryId").asLong()).isEqualTo(categoryIdByName("СУПЫ"));
        assertThat(updated.get("category").asText()).isEqualTo("СУПЫ");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipe_categories", Long.class))
                .isEqualTo(before);
    }
}

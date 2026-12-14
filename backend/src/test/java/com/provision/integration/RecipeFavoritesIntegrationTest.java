package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.entity.MealType;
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

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * k2926: «Любимые блюда» (tasks/recipe-favorites.md).
 *
 * KF-01: PUT идемпотентен (повтор — тоже 204), блюдо видно в ?favorite=true и поле favorite=true в списке.
 * KF-02: отметка ПЕРСОНАЛЬНАЯ: другой пользователь её не видит ни фильтром, ни полем.
 * KF-03: DELETE идемпотентен (повтор и снятие неотмеченного — 204), фильтр пуст.
 * KF-04: 404 на несуществующее/удалённое блюдо, 401 без токена.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("Любимые блюда (k2926) — идемпотентность, персональность, фильтр")
class RecipeFavoritesIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_fav"));
        registry.add("spring.datasource.username", () -> SharedPostgres.username());
        registry.add("spring.datasource.password", () -> SharedPostgres.password());
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static final String RECIPE_NAME = "KF-Любимое блюдо";
    private String adminToken;
    private String userToken;
    private String otherToken;
    private Long recipeId;

    private String auth(String token) { return "Bearer " + token; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "kf-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "kf-user@test.com");
        otherToken = TestUsers.registerUser(mockMvc, objectMapper, "kf-other@test.com");

        MvcResult ing = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"kf-grecha\",\"name\":\"KF Гречка\",\"unit\":\"KG\","
                                + "\"category\":\"Зерновые\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        long ingredientId = objectMapper.readTree(ing.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        RecipeRequest request = new RecipeRequest(
                RECIPE_NAME, MealType.LUNCH, "Тестовые", 15, 2, null, null, null,
                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId, new BigDecimal("0.2"))));
        MvcResult rec = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn();
        recipeId = objectMapper.readTree(rec.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();
    }

    /** Имена блюд из GET /recipes (опционально только любимые). */
    private List<String> recipeNames(String token, boolean favoriteOnly) throws Exception {
        String url = "/api/v1/recipes" + (favoriteOnly ? "?favorite=true" : "");
        MvcResult res = mockMvc.perform(get(url).header("Authorization", auth(token)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        List<String> names = new ArrayList<>();
        body.forEach(node -> names.add(node.get("name").asText()));
        return names;
    }

    /** Поле favorite у блюда в общем списке для этого пользователя. */
    private boolean favoriteFlag(String token) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/v1/recipes").header("Authorization", auth(token)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        for (JsonNode node : body) {
            if (node.get("id").asLong() == recipeId) return node.get("favorite").asBoolean();
        }
        throw new AssertionError("recipe " + recipeId + " not in catalog response");
    }

    @Test
    @DisplayName("KF-01: PUT идемпотентен, блюдо в фильтре и поле favorite=true")
    void putIsIdempotentAndFiltered() throws Exception {
        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());

        assertThat(recipeNames(userToken, true)).contains(RECIPE_NAME);
        assertThat(favoriteFlag(userToken)).isTrue();
    }

    @Test
    @DisplayName("KF-02: отметка личная — другой пользователь её не видит")
    void favoriteIsPersonal() throws Exception {
        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());

        assertThat(recipeNames(otherToken, true)).doesNotContain(RECIPE_NAME);
        assertThat(favoriteFlag(otherToken)).isFalse();
    }

    @Test
    @DisplayName("KF-03: DELETE идемпотентен, после снятия фильтр пуст")
    void deleteIsIdempotent() throws Exception {
        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNoContent());

        assertThat(recipeNames(userToken, true)).doesNotContain(RECIPE_NAME);
        assertThat(favoriteFlag(userToken)).isFalse();
    }

    @Test
    @DisplayName("KF-04: 404 для удалённого/несуществующего блюда, 401 без токена")
    void errorsAreExplicit() throws Exception {
        mockMvc.perform(put("/api/v1/recipes/999999/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/v1/admin/recipes/" + recipeId).header("Authorization", auth(adminToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(put("/api/v1/recipes/" + recipeId + "/favorite").header("Authorization", auth(userToken)))
                .andExpect(status().isNotFound());
    }
}

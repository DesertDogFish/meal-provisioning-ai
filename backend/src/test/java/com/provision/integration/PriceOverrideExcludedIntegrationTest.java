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
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P0 10.12.2026: «чеки на исключённых позициях молча игнорируются» — контракт API.
 *
 * <p>Было: {@code PUT /trips/{id}/price-overrides/{excludedIngredient}} → 200, чек
 * сохраняется, но нигде не считается ({@code progress.facts} не растёт). Такую
 * ловушку контракта закрываем на сервере: 409 {@code EXCLUDED_FROM_SHOPPING} с
 * понятным текстом. {@code DELETE} (снять старый чек) и по-дневные исключения
 * не блокируются: позиция остаётся в закупке, меняется только количество.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("P0: чек по исключённой позиции — 409, а не молчаливый 200")
class PriceOverrideExcludedIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_checks_excluded"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private long tripId;
    private List<Long> copyIngredientIds;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "p0-excluded-checks@test.com");
        tripId = createTripWithMeal();
        copyIngredientIds = jdbc.queryForList(
                "SELECT id FROM ingredients WHERE trip_id = ? ORDER BY id", Long.class, tripId);
        assertThat(copyIngredientIds).as("trip-scoped копии продуктов").hasSizeGreaterThanOrEqualTo(2);
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private void exclude(List<Map<String, Object>> items) throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("items", items))))
                .andExpect(status().isOk());
    }

    private MvcResult putOverride(long ingredientId, String price) throws Exception {
        return mockMvc.perform(put("/api/v1/trips/" + tripId + "/price-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("actualPrice", price))))
                .andReturn();
    }

    private JsonNode progressOfTrip() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/trips")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        for (JsonNode trip : json(result)) {
            if (trip.get("id").asLong() == tripId) {
                return trip.get("progress");
            }
        }
        throw new AssertionError("в списке нет похода " + tripId);
    }

    private long createTripWithMeal() throws Exception {
        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "P0 исключённые чеки",
                                "startDate", "2026-06-01",
                                "endDate", "2026-06-02",
                                "defaultPeople", 2))))
                .andExpect(status().isCreated())
                .andReturn();
        long createdTripId = json(tripResult).get("id").asLong();
        long dayId = json(tripResult).get("days").get(0).get("id").asLong();

        MvcResult recipes = mockMvc.perform(get("/api/v1/recipes")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        long recipeId = -1;
        for (JsonNode recipe : json(recipes)) {
            if (recipe.get("ingredients").size() > 0) {
                recipeId = recipe.get("id").asLong();
                break;
            }
        }
        assertThat(recipeId).as("в сиде есть рецепт с составом").isPositive();

        mockMvc.perform(post("/api/v1/trips/" + createdTripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "DINNER",
                                "recipeId", recipeId))))
                .andExpect(status().isCreated());
        return createdTripId;
    }

    @Test
    @DisplayName("исключённая позиция: PUT чека → 409 EXCLUDED_FROM_SHOPPING, чек не сохранён; DELETE — 204")
    void excludedPositionOverrideRejected() throws Exception {
        long copyId = copyIngredientIds.get(0);
        exclude(List.of(Map.of("ingredientId", copyId)));

        MvcResult rejected = putOverride(copyId, "150.00");
        assertThat(rejected.getResponse().getStatus()).as("PUT чека по исключённой позиции").isEqualTo(409);
        JsonNode error = json(rejected);
        assertThat(error.get("detail").asText()).contains("EXCLUDED_FROM_SHOPPING");
        assertThat(error.get("detail").asText()).contains("исключена из закупки");

        // ничего не сохранилось: в чеках похода пусто
        JsonNode progress = progressOfTrip();
        assertThat(progress.get("facts").asInt()).as("facts по исключённой позиции").isZero();
        // исключённая позиция не попадает в знаменатель «вписано X из Y»
        assertThat(progress.get("checklistTotal").asInt())
                .isEqualTo(copyIngredientIds.size() - 1);

        // снять старый чек по исключённой позиции можно (DELETE не блокируем)
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/price-overrides/" + copyId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("вернули позицию в состав → чек снова принимается (200) и попадает в progress.facts")
    void unexcludedPositionAcceptsCheckAgain() throws Exception {
        long copyId = copyIngredientIds.get(0);
        exclude(List.of(Map.of("ingredientId", copyId)));
        assertThat(putOverride(copyId, "150.00").getResponse().getStatus()).isEqualTo(409);

        // исключений нет — позиция снова в закупке
        exclude(List.of());
        assertThat(putOverride(copyId, "150.00").getResponse().getStatus()).isEqualTo(200);

        JsonNode progress = progressOfTrip();
        assertThat(progress.get("facts").asInt()).as("введённый чек учтён").isEqualTo(1);
        assertThat(progress.get("stage").asText()).isEqualTo("checks");
    }

    @Test
    @DisplayName("по-дневное исключение не блокирует чек: позиция остаётся в закупке")
    void dayScopedExclusionDoesNotBlockCheck() throws Exception {
        long copyId = copyIngredientIds.get(0);
        exclude(List.of(Map.of("ingredientId", copyId, "dayDate", "2026-06-01")));

        assertThat(putOverride(copyId, "120.00").getResponse().getStatus()).isEqualTo(200);
        JsonNode progress = progressOfTrip();
        assertThat(progress.get("facts").asInt()).isEqualTo(1);
    }

    @Test
    @DisplayName("включённая позиция: чек сохраняется, прогресс растёт (контроль)")
    void includedPositionAcceptsCheck() throws Exception {
        long copyId = copyIngredientIds.get(1);
        assertThat(putOverride(copyId, "99.00").getResponse().getStatus()).isEqualTo(200);
        JsonNode progress = progressOfTrip();
        assertThat(progress.get("facts").asInt()).isEqualTo(1);
        assertThat(progress.get("stage").asText()).isEqualTo("checks");
    }
}

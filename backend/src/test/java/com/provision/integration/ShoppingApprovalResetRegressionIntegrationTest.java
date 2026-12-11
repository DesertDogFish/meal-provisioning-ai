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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k1702: утверждение закупки/меню не вечное и не снимается зря.
 *
 * <p>Две половины одного инварианта:
 * <ul>
 *   <li>правка состава через {@link com.provision.service.SubstitutionService}
 *       (все 4 точки: POST/DELETE {@code /substitutions}, POST/DELETE
 *       {@code /ingredient-edits}) снимает ОБА утверждения;</li>
 *   <li>идемпотентный повтор (реплей синка: composition PUT тем же телом, PATCH с тем
 *       же значением, PUT приёма/дня с теми же полями) утверждения НЕ снимает, а
 *       реальное изменение — снимает (не регрессировать); факты (чек, «куплено»,
 *       тот же набор исключений) тоже не снимают.</li>
 * </ul>
 * Наблюдаемое состояние читается из {@code GET /trips/{id}} ({@code menuApproved},
 * {@code shoppingApproved}), а не из внутренних полей сервиса.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k1702: идемпотентность сброса и правки состава через SubstitutionService")
class ShoppingApprovalResetRegressionIntegrationTest {

    private static final String AUTHORIZATION = "Authorization";
    private static final String BEARER = "Bearer ";
    private static final String JSON = MediaType.APPLICATION_JSON_VALUE;

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_shopping_approval_k1702"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private long tripId;
    private long dayId;
    private long mealId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "k1702-extra@test.com");

        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "k1702 проверки",
                                "startDate", "2026-06-01",
                                "endDate", "2026-06-02",
                                "defaultPeople", 2))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode trip = json(tripResult);
        tripId = trip.get("id").asLong();
        dayId = trip.get("days").get(0).get("id").asLong();

        MvcResult recipes = mockMvc.perform(get("/api/v1/recipes")
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isOk())
                .andReturn();
        long recipeId = 0;
        for (JsonNode recipe : json(recipes)) {
            if (recipe.get("ingredients").size() >= 2) {
                recipeId = recipe.get("id").asLong();
                break;
            }
        }
        assertThat(recipeId).as("рецепт с двумя ингредиентами").isPositive();

        MvcResult meal = mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "DINNER", "recipeId", recipeId))))
                .andExpect(status().isCreated())
                .andReturn();
        mealId = json(meal).get("id").asLong();
        ensureApproved();
    }

    // ---------- наблюдаемое состояние похода ----------

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode tripNode() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId)
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isOk())
                .andReturn());
    }

    private void assertApprovals(boolean expected, String point) throws Exception {
        JsonNode trip = tripNode();
        assertThat(trip.get("menuApproved").asBoolean())
                .as("%s: menuApproved", point).isEqualTo(expected);
        assertThat(trip.get("shoppingApproved").asBoolean())
                .as("%s: shoppingApproved", point).isEqualTo(expected);
    }

    /** Оба утверждения включены (каждое — toggle; ставим только выключенные). */
    private void ensureApproved() throws Exception {
        if (!tripNode().get("menuApproved").asBoolean()) {
            mockMvc.perform(post("/api/v1/trips/" + tripId + "/menu-approval")
                            .header(AUTHORIZATION, BEARER + token))
                    .andExpect(status().isOk());
        }
        if (!tripNode().get("shoppingApproved").asBoolean()) {
            mockMvc.perform(post("/api/v1/trips/" + tripId + "/shopping-approval")
                            .header(AUTHORIZATION, BEARER + token))
                    .andExpect(status().isOk());
        }
        assertApprovals(true, "предусловие");
    }

    // ---------- (а) 4 точки SubstitutionService ----------

    @Test
    @DisplayName("(а) POST/DELETE /substitutions и /ingredient-edits снимают оба утверждения")
    void substitutionPointsRevokeApprovals() throws Exception {
        JsonNode composition = composition();
        long recipeId = composition.get("recipeId").asLong();
        long from = composition.get("items").get(0).get("ingredientId").asLong();
        long to = composition.get("items").get(1).get("ingredientId").asLong();

        MvcResult sub = mockMvc.perform(post("/api/v1/trips/" + tripId + "/substitutions")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"recipeId\":" + recipeId + ",\"fromIngredientId\":" + from
                                + ",\"toIngredientId\":" + to + ",\"ratio\":2}"))
                .andExpect(status().isCreated())
                .andReturn();
        assertApprovals(false, "POST /substitutions");

        ensureApproved();
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/substitutions/" + json(sub).get("id").asLong())
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isNoContent());
        assertApprovals(false, "DELETE /substitutions");

        ensureApproved();
        MvcResult edit = mockMvc.perform(post("/api/v1/trips/" + tripId + "/ingredient-edits")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"recipeId\":" + recipeId + ",\"toIngredientId\":" + to
                                + ",\"amountPerServing\":0.05}"))
                .andExpect(status().isCreated())
                .andReturn();
        assertApprovals(false, "POST /ingredient-edits");

        ensureApproved();
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/ingredient-edits/" + json(edit).get("id").asLong())
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isNoContent());
        assertApprovals(false, "DELETE /ingredient-edits");
    }

    // ---------- (б)/(д) composition PUT ----------

    @Test
    @DisplayName("(б/д) повтор composition PUT тем же телом не снимает, реальная правка снимает")
    void compositionPutIsIdempotent() throws Exception {
        JsonNode composition = composition();
        List<Map<String, Object>> items = putItems(composition);
        List<Map<String, Object>> substitutions = putSubstitutions(composition);

        putComposition(items, substitutions);
        assertApprovals(true, "повтор composition PUT");

        Map<String, Object> first = items.get(0);
        first.put("state", "EXCLUDED");
        first.remove("ratio");
        first.remove("amount");
        putComposition(items, substitutions);
        assertApprovals(false, "composition PUT с изменением");
    }

    // ---------- (в)/(д) composition PATCH ----------

    @Test
    @DisplayName("(в/д) PATCH composition с тем же значением не снимает, новая величина снимает")
    void compositionPatchIsIdempotent() throws Exception {
        JsonNode composition = composition();
        long ingredientId = composition.get("items").get(0).get("ingredientId").asLong();

        patchComposition(composition.get("version").asLong(), ingredientId, 1.5);
        assertApprovals(false, "PATCH composition с изменением");

        ensureApproved();
        long version = composition().get("version").asLong();
        patchComposition(version, ingredientId, 1.5);
        assertApprovals(true, "PATCH composition тем же значением");
    }

    // ---------- (г)/(д) updateMeal и updateDay ----------

    @Test
    @DisplayName("(г/д) PUT приёма и дня с теми же полями не снимают, изменения снимают")
    void mealAndDayPutAreIdempotent() throws Exception {
        JsonNode day = tripNode().get("days").get(0);
        JsonNode meal = findMeal(day);

        Map<String, Object> mealBody = new LinkedHashMap<>();
        mealBody.put("mealType", meal.get("mealType").asText());
        mealBody.put("recipeId", meal.get("recipeId").asLong());
        mealBody.put("sortOrder", meal.get("sortOrder").asInt());
        int people = meal.hasNonNull("peopleOverride") ? meal.get("peopleOverride").asInt() : 0;
        if (meal.hasNonNull("peopleOverride")) {
            mealBody.put("peopleOverride", people);
        }

        putMeal(dayId, mealBody);
        assertApprovals(true, "повтор PUT приёма");

        mealBody.put("peopleOverride", people + 3);
        putMeal(dayId, mealBody);
        assertApprovals(false, "PUT приёма с изменением");

        ensureApproved();
        Map<String, Object> dayBody = new LinkedHashMap<>();
        if (day.hasNonNull("peopleOverride")) {
            dayBody.put("peopleOverride", day.get("peopleOverride").asInt());
        }
        putDay(dayId, dayBody);
        assertApprovals(true, "повтор PUT дня");

        dayBody.put("peopleOverride", 5);
        putDay(dayId, dayBody);
        assertApprovals(false, "PUT дня с изменением");
    }

    // ---------- (ж) факты не снимают ----------

    @Test
    @DisplayName("(ж) чек, отметки «куплено» и тот же набор исключений утверждения не снимают")
    void factsDoNotRevokeApprovals() throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/checks-grand")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":1000}"))
                .andExpect(status().isNoContent());
        assertApprovals(true, "checks-grand");

        JsonNode shopping = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isOk())
                .andReturn());
        long ingredientId = shopping.get("items").get(0).get("ingredientId").asLong();
        int stamp = (int) Math.round(shopping.get("items").get(0).get("totalAmount").asDouble() * 1000);
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/checklist-bought")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"ingredientId\":" + ingredientId
                                + ",\"neededStamp\":" + stamp + "}]}"))
                .andExpect(status().isOk());
        assertApprovals(true, "checklist-bought");

        JsonNode exclusions = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isOk())
                .andReturn());
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode e : exclusions) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ingredientId", e.get("ingredientId").asLong());
            row.put("dayDate", e.hasNonNull("dayDate") ? e.get("dayDate").asText() : null);
            items.add(row);
        }
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("items", items))))
                .andExpect(status().isOk());
        assertApprovals(true, "повтор набора исключений");
    }

    // ---------- действия ----------

    private JsonNode composition() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition")
                        .header(AUTHORIZATION, BEARER + token))
                .andExpect(status().isOk())
                .andReturn());
    }

    private void putComposition(List<Map<String, Object>> items, List<Map<String, Object>> substitutions)
            throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("items", items);
        body.put("substitutions", substitutions);
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    private void patchComposition(long version, long ingredientId, double ratio) throws Exception {
        mockMvc.perform(patch("/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition")
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":" + version + ",\"ops\":[{\"op\":\"update\",\"ingredientId\":"
                                + ingredientId + ",\"state\":\"SCALED\",\"ratio\":" + ratio + "}]}"))
                .andExpect(status().isOk());
    }

    private void putMeal(long day, Map<String, Object> body) throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/days/" + day + "/meals/" + mealId)
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    private void putDay(long day, Map<String, Object> body) throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/days/" + day)
                        .header(AUTHORIZATION, BEARER + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    private JsonNode findMeal(JsonNode day) {
        for (JsonNode meal : day.get("meals")) {
            if (meal.get("id").asLong() == mealId) {
                return meal;
            }
        }
        throw new AssertionError("Приём " + mealId + " не найден в дне");
    }

    /** Тело PUT composition из текущего ответа GET (то же состояние = повтор). */
    private List<Map<String, Object>> putItems(JsonNode composition) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode it : composition.get("items")) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ingredientId", it.get("ingredientId").asLong());
            String state = it.get("state").asText();
            row.put("state", state);
            if ("SCALED".equals(state)) {
                if (it.hasNonNull("ratio")) {
                    row.put("ratio", it.get("ratio").asDouble());
                } else {
                    row.put("amount", it.get("effectiveAmount").asDouble());
                }
            } else if ("EXTRA".equals(state)) {
                row.put("amount", it.get("effectiveAmount").asDouble());
            }
            items.add(row);
        }
        return items;
    }

    private List<Map<String, Object>> putSubstitutions(JsonNode composition) {
        List<Map<String, Object>> substitutions = new ArrayList<>();
        for (JsonNode s : composition.get("substitutions")) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("fromIngredientId", s.get("fromIngredientId").asLong());
            row.put("toIngredientId", s.get("toIngredientId").asLong());
            row.put("ratio", s.get("ratio").asDouble());
            substitutions.add(row);
        }
        return substitutions;
    }
}

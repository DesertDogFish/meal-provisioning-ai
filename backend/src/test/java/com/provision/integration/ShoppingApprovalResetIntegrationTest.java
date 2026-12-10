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
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k1681 (10.12.2026): утверждение закупки — не вечное.
 *
 * <p>Владелец: правишь число людей по дню или исключаешь позицию — меню
 * снимается, а «закупка утверждена» остаётся, хотя состав другой. Здесь на
 * КАЖДОЙ точке, влияющей на закупку, проверяем, что {@code shoppingApproved}
 * снимается (и что повтор/неизменяющие действия его не трогают), а отметки
 * «куплено» и введённые чеки остаются на месте.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k1681: сброс shoppingApproved на точках, влияющих на закупку")
class ShoppingApprovalResetIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_shopping_approval"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private String adminToken;
    private long tripId;
    private long dayId;
    private long mealId;
    private long recipeId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "k1681-shop@test.com");
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k1681-shop-admin@test.com");

        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "k1681 утверждение",
                                "startDate", "2026-06-01",
                                "endDate", "2026-06-02",
                                "defaultPeople", 2))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode trip = json(tripResult);
        tripId = trip.get("id").asLong();
        dayId = trip.get("days").get(0).get("id").asLong();

        MvcResult recipes = mockMvc.perform(get("/api/v1/recipes")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        for (JsonNode recipe : json(recipes)) {
            if (recipe.get("ingredients").size() > 0) {
                recipeId = recipe.get("id").asLong();
                break;
            }
        }
        assertThat(recipeId).isPositive();

        MvcResult meal = mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "DINNER", "recipeId", recipeId))))
                .andExpect(status().isCreated())
                .andReturn();
        mealId = json(meal).get("id").asLong();
        ensureApproved();
        assertThat(tripNode().get("shoppingApproved").asBoolean()).as("предусловие: закупка утверждена").isTrue();
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode tripNode() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
    }

    /** Оба утверждения включены (каждое — toggle; ставим только выключенные). */
    private void ensureApproved() throws Exception {
        if (!tripNode().get("menuApproved").asBoolean()) {
            mockMvc.perform(post("/api/v1/trips/" + tripId + "/menu-approval")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk());
        }
        if (!tripNode().get("shoppingApproved").asBoolean()) {
            mockMvc.perform(post("/api/v1/trips/" + tripId + "/shopping-approval")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk());
        }
    }

    private void assertShoppingRevoked(String point) throws Exception {
        JsonNode trip = tripNode();
        assertThat(trip.get("shoppingApproved").asBoolean())
                .as("%s: утверждение закупки снято", point).isFalse();
    }

    @Test
    @DisplayName("правка числа людей по дню снимает утверждение закупки")
    void dayPeopleChange() throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/days/" + dayId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"peopleOverride\":3}"))
                .andExpect(status().isOk());
        assertShoppingRevoked("updateDay");
    }

    @Test
    @DisplayName("добавление блюда снимает утверждение закупки")
    void addMeal() throws Exception {
        mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "BREAKFAST", "recipeId", recipeId))))
                .andExpect(status().isCreated());
        assertShoppingRevoked("addMeal");
    }

    @Test
    @DisplayName("правка блюда снимает утверждение закупки")
    void updateMeal() throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals/" + mealId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "DINNER", "recipeId", recipeId, "peopleOverride", 3))))
                .andExpect(status().isOk());
        assertShoppingRevoked("updateMeal");
    }

    @Test
    @DisplayName("удаление блюда снимает утверждение закупки")
    void deleteMeal() throws Exception {
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals/" + mealId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        assertShoppingRevoked("deleteMeal");
    }

    @Test
    @DisplayName("изменение состава блюда снимает утверждение закупки")
    void compositionChange() throws Exception {
        JsonNode composition = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        JsonNode items = composition.get("items");
        assertThat(items.size()).isPositive();
        long ingredientId = items.get(0).get("ingredientId").asLong();
        long version = composition.get("version").asLong();

        mockMvc.perform(patch("/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "version", version,
                                "ops", java.util.List.of(Map.of(
                                        "op", "update",
                                        "ingredientId", ingredientId,
                                        "state", "SCALED",
                                        "ratio", 1.5))))))
                .andExpect(status().isOk());
        assertShoppingRevoked("composition");
    }

    @Test
    @DisplayName("ручная позиция (добавление и удаление) снимает утверждение закупки")
    void manualItems() throws Exception {
        MvcResult ingredient = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"k1681-manual\",\"name\":\"Салфетки\",\"unit\":\"PCS\",\"pieceWeightG\":10,\"category\":\"Хозтовары\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        long ingredientId = json(ingredient).get("id").asLong();

        MvcResult created = mockMvc.perform(post("/api/v1/trips/" + tripId + "/manual-items")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ingredientId\":" + ingredientId + ",\"amount\":1}"))
                .andExpect(status().isCreated())
                .andReturn();
        assertShoppingRevoked("manual create");
        long itemId = json(created).get("id").asLong();

        ensureApproved();
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/manual-items/" + itemId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        assertShoppingRevoked("manual delete");
    }

    @Test
    @DisplayName("правка количества и её снятие снимают утверждение; повтор того же числа — нет")
    void amountOverrides() throws Exception {
        JsonNode shopping = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        long ingredientId = shopping.get("items").get(0).get("ingredientId").asLong();

        mockMvc.perform(put("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":0.5}"))
                .andExpect(status().isOk());
        assertShoppingRevoked("amount override");

        // повтор того же числа (ретрай синка) не должен сбрасывать уже заново утверждённое
        ensureApproved();
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":0.5}"))
                .andExpect(status().isOk());
        assertThat(tripNode().get("shoppingApproved").asBoolean())
                .as("идемпотентный PUT того же количества не снимает утверждение").isTrue();

        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        assertShoppingRevoked("amount override delete");
    }

    @Test
    @DisplayName("исключение/возврат позиции снимают утверждение; PUT того же набора — нет")
    void exclusions() throws Exception {
        JsonNode shopping = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        long ingredientId = shopping.get("items").get(0).get("ingredientId").asLong();
        String body = "{\"items\":[{\"ingredientId\":" + ingredientId + ",\"dayDate\":null}]}";

        mockMvc.perform(put("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk());
        assertShoppingRevoked("exclusion add");

        ensureApproved();
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk());
        assertThat(tripNode().get("shoppingApproved").asBoolean())
                .as("идемпотентный PUT того же набора не снимает утверждение").isTrue();

        mockMvc.perform(put("/api/v1/trips/" + tripId + "/shopping-exclusions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[]}"))
                .andExpect(status().isOk());
        assertShoppingRevoked("exclusion return");
    }

    @Test
    @DisplayName("смена дат/людей похода снимает утверждение, смена только названия — нет")
    void tripUpdate() throws Exception {
        mockMvc.perform(put("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Новое имя\",\"startDate\":\"2026-06-01\",\"endDate\":\"2026-06-02\",\"defaultPeople\":2}"))
                .andExpect(status().isOk());
        assertThat(tripNode().get("shoppingApproved").asBoolean())
                .as("переименование не меняет закупку").isTrue();

        mockMvc.perform(put("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Новое имя\",\"startDate\":\"2026-06-01\",\"endDate\":\"2026-06-02\",\"defaultPeople\":5}"))
                .andExpect(status().isOk());
        assertShoppingRevoked("trip defaultPeople");
    }

    @Test
    @DisplayName("отметки «куплено» и введённые чеки не теряются при сбросе утверждения")
    void keepsBoughtAndChecks() throws Exception {
        JsonNode shopping = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        long ingredientId = shopping.get("items").get(0).get("ingredientId").asLong();
        int stamp = (int) Math.round(shopping.get("items").get(0).get("totalAmount").asDouble() * 1000);

        mockMvc.perform(put("/api/v1/trips/" + tripId + "/checklist-bought")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"ingredientId\":" + ingredientId + ",\"neededStamp\":" + stamp + "}]}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/price-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"actualPrice\":100,\"comment\":\"чек\"}"))
                .andExpect(status().isOk());

        // точка, снимающая утверждение закупки
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/days/" + dayId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"peopleOverride\":4}"))
                .andExpect(status().isOk());
        assertShoppingRevoked("day people");

        JsonNode bought = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/checklist-bought")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        assertThat(bought.size()).as("отметка «куплено» сохранилась").isPositive();

        JsonNode overrides = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/price-overrides")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        assertThat(overrides.size()).as("введённый чек сохранился").isPositive();
    }
}

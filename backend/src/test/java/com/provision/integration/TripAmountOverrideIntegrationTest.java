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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k1681 (10.12.2026): «правка количества» в ② — контракт API оверрайдов
 * количества (PUT/DELETE + GET списка, owner-only, upsert, снятие = DELETE).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k1681: оверрайды количества в закупке похода")
class TripAmountOverrideIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_amount_overrides"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private long tripId;
    private long ingredientId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "k1681-amount@test.com");
        tripId = createTripWithMealAndIngredient();
        ingredientId = firstShoppingIngredientId();
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private long createTripWithMealAndIngredient() throws Exception {
        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "k1681 количество",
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
        assertThat(recipeId).isPositive();
        mockMvc.perform(post("/api/v1/trips/" + createdTripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mealType", "DINNER",
                                "recipeId", recipeId))))
                .andExpect(status().isCreated());
        return createdTripId;
    }

    /** id продукта из закупки похода (trip-scoped снепшот или глобальный id). */
    private long firstShoppingIngredientId() throws Exception {
        JsonNode shopping = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        JsonNode items = shopping.get("items");
        assertThat(items.size()).as("в закупке есть позиции").isPositive();
        return items.get(0).get("ingredientId").asLong();
    }

    private MvcResult putAmount(Object amount) throws Exception {
        return mockMvc.perform(put("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("amount", amount))))
                .andReturn();
    }

    @Test
    @DisplayName("PUT создаёт оверрайд, GET списка его отдаёт; повторный PUT перезаписывает")
    void putAndGet() throws Exception {
        assertThat(putAmount("0.5").getResponse().getStatus()).isEqualTo(200);

        JsonNode list = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/amount-overrides")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
        assertThat(list.size()).isEqualTo(1);
        assertThat(list.get(0).get("ingredientId").asLong()).isEqualTo(ingredientId);
        assertThat(list.get(0).get("amount").decimalValue()).isEqualByComparingTo("0.5");

        assertThat(putAmount("0.25").getResponse().getStatus()).isEqualTo(200);
        JsonNode after = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/amount-overrides")
                        .header("Authorization", "Bearer " + token))
                .andReturn());
        assertThat(after.size()).as("upsert, не дубль").isEqualTo(1);
        assertThat(after.get(0).get("amount").decimalValue()).isEqualByComparingTo("0.25");
    }

    @Test
    @DisplayName("DELETE снимает правку — список пуст, повторный DELETE 204")
    void deleteClears() throws Exception {
        putAmount("1");
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        JsonNode list = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/amount-overrides")
                        .header("Authorization", "Bearer " + token))
                .andReturn());
        assertThat(list.size()).isZero();

        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("отрицательное количество → 400")
    void negativeRejected() throws Exception {
        assertThat(putAmount("-1").getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("чужой поход → 404 (GET/PUT/DELETE)")
    void foreignTripNotFound() throws Exception {
        String other = TestUsers.registerUser(mockMvc, objectMapper, "k1681-other@test.com");
        mockMvc.perform(get("/api/v1/trips/" + tripId + "/amount-overrides")
                        .header("Authorization", "Bearer " + other))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + other)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("amount", 1))))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/amount-overrides/" + ingredientId)
                        .header("Authorization", "Bearer " + other))
                .andExpect(status().isNotFound());
    }
}

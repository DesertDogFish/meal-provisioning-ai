package com.provision.integration;
import java.nio.charset.StandardCharsets;

import tools.jackson.databind.ObjectMapper;
import com.provision.dto.ingredient.IngredientRequest;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.trip.TripMealRequest;
import com.provision.dto.trip.TripRequest;
import com.provision.entity.MealType;
import com.provision.entity.UnitOfMeasure;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Integration tests for conflict scenarios
 * ING-05, ING-06, REC-07
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Conflict Integration Tests")
class ConflictIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_conflict"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Autowired
    private org.flywaydb.core.Flyway flyway;

    private String adminToken;
    private String userToken;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);

        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "user@test.com");
    }

    @Test
    @Order(1)
    @DisplayName("ING-05: Cannot delete ingredient used in recipe - returns 409 with recipe list")
    void ing05_cannotDeleteUsedIngredient() throws Exception {
        Long ingredientId = createIngredient("Гречка тестовая ING-" + System.nanoTime());
        createRecipe(ingredientId, "Гречка тестовая REC-" + System.nanoTime());

        mockMvc.perform(delete("/api/v1/admin/ingredients/" + ingredientId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.detail").exists());
    }

    @Test
    @Order(2)
    @DisplayName("ING-06: Cannot update ingredient used in recipe - returns 409")
    void ing06_cannotUpdateUsedIngredient() throws Exception {
        Long ingredientId = createIngredient("Гречка тестовая ING-" + System.nanoTime());
        createRecipe(ingredientId, "Гречка тестовая REC-" + System.nanoTime());

        IngredientRequest updateRequest = new IngredientRequest(
                null,
                "Гречка обновленная",
                UnitOfMeasure.KG,
                "Крупы",
                null,
                null,
                null,
                null
        );
        mockMvc.perform(put("/api/v1/admin/ingredients/" + ingredientId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateRequest)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    @Order(3)
    @DisplayName("REC-07 (V20): recipe used by trip is deletable — trip keeps snapshot copy")
    void rec07_usedRecipeDeletableViaSnapshot() throws Exception {
        Long ingredientId = createIngredient("Гречка тестовая ING-" + System.nanoTime());
        Long recipeId = createRecipe(ingredientId, "Гречка тестовая REC-" + System.nanoTime());

        TripRequest tripRequest = new TripRequest(
                "Test Trip",
                LocalDate.of(2026, 5, 12),
                LocalDate.of(2026, 5, 14),
                4,
                "Test notes"
        );
        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(tripRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        Map<String, Object> tripData = objectMapper.readValue(
                tripResult.getResponse().getContentAsString(StandardCharsets.UTF_8), Map.class);
        Long tripId = Long.valueOf(tripData.get("id").toString());

        List<Map<String, Object>> days = (List<Map<String, Object>>) tripData.get("days");
        Long dayId = Long.valueOf(days.get(0).get("id").toString());

        TripMealRequest mealRequest = new TripMealRequest(
                MealType.LUNCH,
                recipeId,
                null,
                1
        );
        mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(mealRequest)))
                .andExpect(status().isCreated());

        mockMvc.perform(delete("/api/v1/admin/recipes/" + recipeId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/recipes/" + recipeId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isNotFound());
    }

    private Long createIngredient(String name) throws Exception {
        IngredientRequest request = new IngredientRequest(
                null,
                name,
                UnitOfMeasure.KG,
                "Крупы",
                null,
                null,
                null,
                null
        );
        MvcResult result = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn();
        Map<String, Object> data = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8), Map.class);
        return Long.valueOf(data.get("id").toString());
    }

    private Long createRecipe(Long ingredientId, String name) throws Exception {
        RecipeRequest request = new RecipeRequest(
                name,
                MealType.LUNCH,
                null,
                null,
                4,
                450,
                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId, new BigDecimal("0.8")))
        );
        MvcResult result = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn();
        Map<String, Object> data = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8), Map.class);
        return Long.valueOf(data.get("id").toString());
    }
}

package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.dto.trip.TripRequest;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Контракт маршрута правок состава похода.
 *
 * Фронт (`src/api/tripEdits.ts:42`) и мок зовут `GET /api/v1/trips/{id}/ingredient-edits`.
 * Бэкенд держал этот маршрут под `/api/v1/trips/{id}/substitutions` — реальный вызов
 * получал 404, а `tripLoader` глушил его `.catch(() => [])`: правки состава не
 * доезжали бесшумно. Здесь закрепляется канонический адрес.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Trip Ingredient Edits Route Integration Tests")
class TripIngredientEditsIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_edits"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static String userToken;
    private static Long tripId;
    private static Long recipeId;
    private static Long ingredientA;
    private static Long ingredientB;

    private String auth(String t) { return "Bearer " + t; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "edits-user@test.com");
        String adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "edits-admin@test.com");

        ingredientA = createIngredient(adminToken, "edits-a", "EDITS Гречка");
        ingredientB = createIngredient(adminToken, "edits-b", "EDITS Соль");

        MvcResult tripRes = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TripRequest(
                                "EDITS Поход",
                                LocalDate.now().plusDays(50),
                                LocalDate.now().plusDays(52),
                                2,
                                null))))
                .andExpect(status().isCreated())
                .andReturn();
        tripId = objectMapper.readTree(tripRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();

        MvcResult recipeRes = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"EDITS Блюдо\",\"mealType\":\"BREAKFAST\",\"baseServings\":2,"
                                + "\"ingredients\":[{\"ingredientId\":" + ingredientA + ",\"amount\":100}]}"))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode recipe = objectMapper.readTree(recipeRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        recipeId = recipe.get("id").asLong();
    }

    private Long createIngredient(String adminToken, String code, String name) throws Exception {
        MvcResult r = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\",\"name\":\"" + name + "\",\"unit\":\"KG\",\"category\":\"Зерновые\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();
    }

    @Test
    @Order(1)
    @DisplayName("EDITS-01: POST правки состава -> GET /trips/{id}/ingredient-edits отдаёт её")
    void editsCreatedAndListedOnCanonicalRoute() throws Exception {
        // POST по каноническому адресу — правка создаётся.
        mockMvc.perform(post("/api/v1/trips/" + tripId + "/ingredient-edits")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"recipeId\":" + recipeId + ",\"fromIngredientId\":" + ingredientA
                                + ",\"toIngredientId\":" + ingredientB + ",\"ratio\":1}"))
                .andExpect(status().isCreated());

        // GET по тому же адресу — правка доступна (было 404).
        MvcResult listRes = mockMvc.perform(get("/api/v1/trips/" + tripId + "/ingredient-edits")
                        .header("Authorization", auth(userToken)))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode list = objectMapper.readTree(listRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(list.isArray()).isTrue();
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("recipeId").asLong()).isEqualTo(recipeId);
    }

    @Test
    @Order(2)
    @DisplayName("EDITS-02: GET чужого похода -> 404 (изоляция)")
    void editsOnForeignKeyNotFound() throws Exception {
        String otherToken = TestUsers.registerUser(mockMvc, objectMapper, "edits-other@test.com");
        mockMvc.perform(get("/api/v1/trips/" + tripId + "/ingredient-edits")
                        .header("Authorization", auth(otherToken)))
                .andExpect(status().isNotFound());
    }

    @Test
    @Order(3)
    @DisplayName("EDITS-03: без Authorization -> 401")
    void editsWithoutAuthUnauthorized() throws Exception {
        mockMvc.perform(get("/api/v1/trips/" + tripId + "/ingredient-edits"))
                .andExpect(status().isUnauthorized());
    }
}
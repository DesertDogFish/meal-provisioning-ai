package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.trip.TripMealRequest;
import com.provision.dto.trip.TripRequest;
import com.provision.entity.MealType;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадачи 1–4.
 *
 * Текст рецепта у блюда: `recipes.instructions` / `recipes.description` (V41).
 * Ключевое требование владельца: текст — ОДИН блок (переводы строк значимы),
 * он копируется в снепшот похода, но, в отличие от состава (V20),
 * **редактируется в походе** и при этом не трогает глобальный каталог.
 *
 * RI-01: текст сохраняется и возвращается с переводами строк и юникодом.
 * RI-02: текст копируется в снепшот при создании похода (иначе рецепт «пропадёт»).
 * RI-03: правка каталога НЕ меняет текст в существующем походе (изоляция V20).
 * RI-04: правка текста у снепшота НЕ меняет каталог (осознанное отступление).
 * RI-05: null допустим (рецепт не заполнен), сверхлимитный текст отклоняется.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Recipe instructions (V41) — текст рецепта и изоляция снепшота")
class RecipeInstructionsIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_instr"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private static String adminToken;
    private static String userToken;
    private static Long ingredientId;
    private static Long recipeId;
    private static Long tripId;

    private static final String RECIPE_NAME = "RI-Блюдо с рецептом";
    /** Многострочный текст — ровно то, что ломается, если считать текст «одной строкой». */
    private static final String INSTRUCTIONS =
            "1. Промыть крупу.\n2. Залить водой 1:2.\n3. Варить 20 минут.\n\nПодавать горячим.";
    private static final String DESCRIPTION = "Простая гречка";
    private static final String EDITED_IN_TRIP = "Походная версия:\n1. Залить кипятком.\n2. Подождать.";

    private String auth(String t) { return "Bearer " + t; }

    private RecipeRequest request(String instructions) {
        return new RecipeRequest(
                RECIPE_NAME, MealType.LUNCH, "Тестовые", 20, 2, null,
                DESCRIPTION, instructions,
                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId, new BigDecimal("0.2"))));
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "ri-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "ri-user@test.com");

        MvcResult ing = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"ri-grecha\",\"name\":\"RI Гречка\",\"unit\":\"KG\","
                                + "\"category\":\"Зерновые\",\"kcalPer100g\":343,\"packSize\":0.9,"
                                + "\"roundToPacks\":true}"))
                .andExpect(status().isCreated())
                .andReturn();
        ingredientId = objectMapper.readTree(ing.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        MvcResult rec = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request(INSTRUCTIONS))))
                .andExpect(status().isCreated())
                .andReturn();
        recipeId = objectMapper.readTree(rec.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        MvcResult tripRes = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TripRequest(
                                "RI Поход", LocalDate.now().plusDays(40), LocalDate.now().plusDays(41), 2, null))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode trip = objectMapper.readTree(tripRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        tripId = trip.get("id").asLong();
        Long dayId = trip.get("days").get(0).get("id").asLong();
        mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new TripMealRequest(MealType.LUNCH, recipeId, null, 0))))
                .andExpect(status().isCreated());
    }

    private JsonNode globalRecipe() throws Exception {
        MvcResult res = mockMvc.perform(get("/api/v1/recipes").header("Authorization", auth(userToken)))
                .andExpect(status().isOk())
                .andReturn();
        for (JsonNode r : objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8))) {
            if (r.get("id").asLong() == recipeId) return r;
        }
        return null;
    }

    private JsonNode tripSnapshot() throws Exception {
        MvcResult res = mockMvc.perform(get("/api/v1/trips/" + tripId + "/recipes")
                        .header("Authorization", auth(userToken)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode arr = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        return arr.size() > 0 ? arr.get(0) : null;
    }

    @Test
    @Order(1)
    @DisplayName("RI-01: многострочный текст и описание сохраняются и возвращаются как есть")
    void ri01_instructionsStored() throws Exception {
        JsonNode rec = globalRecipe();
        assertThat(rec).isNotNull();
        assertThat(rec.get("instructions").asText()).isEqualTo(INSTRUCTIONS);
        assertThat(rec.get("description").asText()).isEqualTo(DESCRIPTION);
        // переводы строк не схлопнулись
        assertThat(rec.get("instructions").asText().split("\n", -1).length).isGreaterThan(1);
    }

    @Test
    @Order(2)
    @DisplayName("RI-02: текст скопирован в снепшот похода при создании")
    void ri02_snapshotGotInstructions() throws Exception {
        JsonNode snap = tripSnapshot();
        assertThat(snap).isNotNull();
        assertThat(snap.get("instructions").asText())
                .as("главный риск задачи: без копирования рецепт пропадает в походе")
                .isEqualTo(INSTRUCTIONS);
        assertThat(snap.get("description").asText()).isEqualTo(DESCRIPTION);
    }

    @Test
    @Order(3)
    @DisplayName("RI-03: правка каталога не меняет текст в существующем походе (изоляция V20)")
    void ri03_catalogEditDoesNotLeakIntoTrip() throws Exception {
        mockMvc.perform(put("/api/v1/admin/recipes/" + recipeId)
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request("Каталожная версия\n1. Иначе."))))
                .andExpect(status().isOk());

        assertThat(tripSnapshot().get("instructions").asText())
                .as("поход живёт на своей копии — каталог его не перезаписывает")
                .isEqualTo(INSTRUCTIONS);
    }

    @Test
    @Order(4)
    @DisplayName("RI-04: правка текста в походе не трогает каталог (осознанное отступление)")
    void ri04_tripEditDoesNotLeakIntoCatalog() throws Exception {
        // актуальный текст каталога — тот, что записал RI-03
        String catalogBefore = globalRecipe().get("instructions").asText();

        // правим именно снепшот похода (PUT /admin/recipes/{id} по id копии)
        JsonNode snap = tripSnapshot();
        assertThat(snap).isNotNull();
        long snapshotId = snap.get("id").asLong();
        mockMvc.perform(put("/api/v1/admin/recipes/" + snapshotId)
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RecipeRequest(
                                RECIPE_NAME, MealType.LUNCH, "Тестовые", 20, 2, null,
                                DESCRIPTION, EDITED_IN_TRIP,
                                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId,
                                        new BigDecimal("0.2")))))))
                .andExpect(status().isOk());

        assertThat(tripSnapshot().get("instructions").asText()).isEqualTo(EDITED_IN_TRIP);
        assertThat(globalRecipe().get("instructions").asText())
                .as("правка в походе не должна менять глобальный каталог")
                .isEqualTo(catalogBefore);
    }

    @Test
    @Order(5)
    @DisplayName("RI-05: null допустим, сверхлимитный текст отклоняется (400)")
    void ri05_validation() throws Exception {
        // null — «рецепт не заполнен», это легальное состояние
        MvcResult created = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RecipeRequest(
                                "RI-Без рецепта", MealType.LUNCH, "Тестовые", 5, 1, null,
                                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId,
                                        new BigDecimal("0.1")))))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode body = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.get("instructions").isNull()).isTrue();

        // 20001 символ — сверх @Size(max = 20000)
        String tooLong = "x".repeat(20001);
        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request(tooLong))))
                .andExpect(status().isBadRequest());

        // ровно 20000 — граница включительна
        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request("y".repeat(20000)))))
                .andExpect(status().isCreated());
    }
}

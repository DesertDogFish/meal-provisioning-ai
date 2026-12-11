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
 * k1679 (10.12.2026): «общая сумма чека» — контракт API.
 *
 * <p>Было: поле ввода общей суммы жило только в состоянии экрана «Чеки»: ушёл в
 * «Итог»/перезагрузил — суммы нет, этап «Чеки» не зелёный. Теперь это поле
 * похода ({@code trips.checks_grand_total}) с PUT/DELETE 204. Общая сумма
 * главнее построчных чеков — прогресс карточки считает её фактом.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k1679: общая сумма чека — PUT/DELETE 204 и в GET похода")
class ChecksGrandTotalIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_checks_grand"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private long tripId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "k1679-grand@test.com");
        tripId = createTripWithMeal();
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private long createTripWithMeal() throws Exception {
        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "k1679 общая сумма",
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

    private MvcResult putGrand(Object amount) throws Exception {
        return mockMvc.perform(put("/api/v1/trips/" + tripId + "/checks-grand")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("amount", amount))))
                .andReturn();
    }

    private JsonNode tripBody() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn());
    }

    private JsonNode progress() throws Exception {
        MvcResult list = mockMvc.perform(get("/api/v1/trips")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        for (JsonNode trip : json(list)) {
            if (trip.get("id").asLong() == tripId) {
                return trip.get("progress");
            }
        }
        throw new AssertionError("в списке нет похода " + tripId);
    }

    @Test
    @DisplayName("PUT 5000 → 204; GET похода отдаёт checksGrandTotal=5000; прогресс = 5000 и все чеки")
    void putStoresGrandTotal() throws Exception {
        // k1651: сумма чека — отдельный скаляр, версия ПОХОДА не должна меняться,
        // иначе офлайн-очередь конфликтует с каналом «взято» (checklist-bought).
        Long versionBefore = jdbc.queryForObject(
                "SELECT version FROM trips WHERE id = ?", Long.class, tripId);

        assertThat(putGrand("5000.00").getResponse().getStatus()).isEqualTo(204);

        Long versionAfter = jdbc.queryForObject(
                "SELECT version FROM trips WHERE id = ?", Long.class, tripId);
        assertThat(versionAfter).as("PUT checks-grand не бампает версию похода")
                .isEqualTo(versionBefore);

        assertThat(tripBody().get("checksGrandTotal").decimalValue()).isEqualByComparingTo("5000.00");

        JsonNode progress = progress();
        assertThat(progress.get("totalCost").decimalValue()).isEqualByComparingTo("5000");
        assertThat(progress.get("costPerPerson").decimalValue())
                .isEqualByComparingTo("2500"); // 5000 / 2 человека
        assertThat(progress.get("facts").asInt()).as("общая сумма закрывает все чеки")
                .isEqualTo(progress.get("checklistTotal").asInt());
        assertThat(progress.get("stage").asText()).isEqualTo("checks");
    }

    @Test
    @DisplayName("повторный PUT перезаписывает значение (upsert), не дублирует")
    void putTwiceUpdates() throws Exception {
        assertThat(putGrand("100").getResponse().getStatus()).isEqualTo(204);
        assertThat(putGrand("250").getResponse().getStatus()).isEqualTo(204);
        assertThat(tripBody().get("checksGrandTotal").decimalValue()).isEqualByComparingTo("250");
    }

    @Test
    @DisplayName("DELETE → 204 и значение снимается (снова план по позициям)")
    void deleteClearsGrandTotal() throws Exception {
        assertThat(putGrand("5000").getResponse().getStatus()).isEqualTo(204);

        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/checks-grand")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());

        assertThat(tripBody().get("checksGrandTotal").isNull()).as("после DELETE — null").isTrue();
        JsonNode progress = progress();
        assertThat(progress.get("facts").asInt()).isZero();
        assertThat(progress.get("totalCost").decimalValue())
                .as("снова сумма по позициям, не 5000").isNotEqualByComparingTo("5000");
    }

    @Test
    @DisplayName("PUT 0 → 204 и сумма снимается (0 = очистка, как DELETE)")
    void zeroClearsGrandTotal() throws Exception {
        assertThat(putGrand("5000").getResponse().getStatus()).isEqualTo(204);

        assertThat(putGrand("0").getResponse().getStatus()).isEqualTo(204);

        assertThat(tripBody().get("checksGrandTotal").isNull()).as("PUT 0 снимает сумму").isTrue();
        JsonNode progress = progress();
        assertThat(progress.get("facts").asInt()).isZero();
        assertThat(progress.get("totalCost").decimalValue())
                .as("снова сумма по позициям, не 5000").isNotEqualByComparingTo("5000");
    }

    @Test
    @DisplayName("отрицательная сумма → 400 (0 допустим: очистка)")
    void negativeRejected() throws Exception {
        assertThat(putGrand("-1").getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("PUT/DELETE чужого похода → 404 (owner-only)")
    void foreignTripNotFound() throws Exception {
        String other = TestUsers.registerUser(mockMvc, objectMapper, "k1679-other@test.com");
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/checks-grand")
                        .header("Authorization", "Bearer " + other)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("amount", 10))))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/trips/" + tripId + "/checks-grand")
                        .header("Authorization", "Bearer " + other))
                .andExpect(status().isNotFound());
    }
}

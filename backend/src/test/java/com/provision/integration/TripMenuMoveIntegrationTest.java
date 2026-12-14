package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.provision.repository.RecipeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k3059 (§7а): PATCH порядка/переноса блюд и ручных позиций через HTTP.
 *
 * <p>Проверяется живой путь контроллер → сервис → БД: id блюда/позиции
 * сохраняется, день меняется, позиции дня плотные 0..n-1, права владельца
 * (чужой поход = 404), валидация position ≥ 0 (400) и адресные ошибки (404).</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("Menu move/position PATCH (k3059)")
class TripMenuMoveIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_menu_move"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private RecipeRepository recipeRepository;
    @Autowired private com.provision.repository.IngredientRepository ingredientRepository;

    private String userToken;
    private String otherToken;
    private Long tripId;
    private Long day1;
    private Long day2;
    private Long ingredientId;
    private List<Long> recipeIds;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "menu-move@test.com");
        otherToken = TestUsers.registerUser(mockMvc, objectMapper, "menu-move-other@test.com");

        // Продукт из сида каталога: ручной позиции нужен только существующий ingredientId.
        ingredientId = ingredientRepository.findAll().stream()
                .filter(i -> i.getTripId() == null)
                .findFirst()
                .orElseThrow()
                .getId();

        MvcResult trip = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Поход переноса\",\"startDate\":\"2026-06-01\",\"endDate\":\"2026-06-03\",\"defaultPeople\":2}"))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode tripJson = json(trip);
        tripId = tripJson.get("id").asLong();
        JsonNode days = tripJson.get("days");
        assertThat(days).hasSize(3);
        day1 = days.get(0).get("id").asLong();
        day2 = days.get(1).get("id").asLong();

        recipeIds = recipeRepository.findAll().stream()
                .filter(r -> r.getTripId() == null)
                .limit(3)
                .map(com.provision.entity.Recipe::getId)
                .toList();
        assertThat(recipeIds).hasSize(3);
    }

    // --- блюда ---

    @Test
    @DisplayName("перестановка в дне: тот же id, плотные позиции 0..n-1")
    void reorderWithinDay() throws Exception {
        Long m1 = addMeal(day1);
        Long m2 = addMeal(day1);
        Long m3 = addMeal(day1);

        JsonNode moved = patchJson("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m3,
                userToken, "{\"dayId\":" + day1 + ",\"position\":0}");
        assertThat(moved.get("id").asLong()).isEqualTo(m3);
        assertThat(moved.get("position").asInt()).isZero();

        JsonNode day = dayOf(tripJson(), day1);
        assertThat(mealIdsInServerOrder(day)).containsExactly(m3, m1, m2);
        assertThat(positionsInServerOrder(day)).containsExactly(0, 1, 2);
    }

    @Test
    @DisplayName("перенос между днями: блюдо с тем же id уходит в целевой день, оба дня уплотнены")
    void moveMealToAnotherDay() throws Exception {
        Long m1 = addMeal(day1, 0);
        Long m2 = addMeal(day1, 1);
        Long m3 = addMeal(day1, 2);
        Long target = addMeal(day2, 0);

        String movedName = patchJson("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m2,
                userToken, "{\"dayId\":" + day2 + ",\"position\":0}").get("recipeName").asText();

        // Закупка и «Итог» не хранятся: они считаются из меню при чтении (у похода
        // сохранена только общая сумма чека). Поэтому проверяем источник - сводку
        // по дням: перенесённое блюдо ушло из первого дня во второй.
        JsonNode menu = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/menu")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn());
        assertThat(menuForDate(menu, "2026-06-01").toString()).doesNotContain(movedName);
        assertThat(menuForDate(menu, "2026-06-02").toString()).contains(movedName);

        JsonNode trip = tripJson();
        assertThat(dayOf(trip, day1).get("meals")).hasSize(2);
        assertThat(mealIdsInServerOrder(dayOf(trip, day1))).containsExactly(m1, m3);
        assertThat(positionsInServerOrder(dayOf(trip, day1))).containsExactly(0, 1);
        assertThat(mealIdsInServerOrder(dayOf(trip, day2))).containsExactly(m2, target);
        assertThat(positionsInServerOrder(dayOf(trip, day2))).containsExactly(0, 1);
    }

    @Test
    @DisplayName("position больше длины дня зажимается в конец")
    void positionClamped() throws Exception {
        Long m1 = addMeal(day1);
        Long m2 = addMeal(day1);

        JsonNode moved = patchJson("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m1,
                userToken, "{\"dayId\":" + day1 + ",\"position\":99}");

        assertThat(moved.get("position").asInt()).isEqualTo(1);
        assertThat(mealIdsInServerOrder(dayOf(tripJson(), day1))).containsExactly(m2, m1);
    }

    @Test
    @DisplayName("400: position < 0 и отсутствие position; 404: чужой поход, чужой день, чужое блюдо")
    void validationAndOwnership() throws Exception {
        Long m1 = addMeal(day1);

        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m1,
                userToken, "{\"dayId\":" + day1 + ",\"position\":-1}")).isEqualTo(400);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m1,
                userToken, "{\"dayId\":" + day1 + "}")).isEqualTo(400);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m1,
                otherToken, "{\"dayId\":" + day1 + ",\"position\":0}")).isEqualTo(404);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day2 + "/meals/" + m1,
                userToken, "{\"dayId\":" + day2 + ",\"position\":0}")).isEqualTo(404);
        Long mealOfDay2 = addMeal(day2);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + mealOfDay2,
                userToken, "{\"dayId\":" + day2 + ",\"position\":0}")).as("блюдо не из этого дня").isEqualTo(404);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/days/" + day1 + "/meals/" + m1,
                userToken, "{\"dayId\":99999999,\"position\":0}")).as("целевой день чужой/неизвестный").isEqualTo(404);
    }

    // --- ручные позиции ---

    @Test
    @DisplayName("ручная позиция: порядок в дне, перенос в другой день и на весь поход")
    void manualItemMove() throws Exception {
        Long a = addManual(day1);
        Long b = addManual(day1);

        JsonNode reordered = patchJson("/api/v1/trips/" + tripId + "/manual-items/" + b,
                userToken, "{\"tripDayId\":" + day1 + ",\"position\":0}");
        assertThat(reordered.get("id").asLong()).isEqualTo(b);
        assertThat(reordered.get("dayId").asLong()).isEqualTo(day1);
        assertThat(reordered.get("position").asInt()).isZero();

        JsonNode moved = patchJson("/api/v1/trips/" + tripId + "/manual-items/" + a,
                userToken, "{\"tripDayId\":" + day2 + ",\"position\":0}");
        assertThat(moved.get("dayId").asLong()).isEqualTo(day2);

        JsonNode tripLevel = patchJson("/api/v1/trips/" + tripId + "/manual-items/" + a,
                userToken, "{\"tripDayId\":null,\"position\":0}");
        assertThat(tripLevel.get("dayId").isNull()).isTrue();

        JsonNode list = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/manual-items")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn());
        assertThat(list).hasSize(2);
    }

    @Test
    @DisplayName("ручная позиция: 400 position < 0, 404 чужой поход/день")
    void manualItemValidation() throws Exception {
        Long a = addManual(day1);

        assertThat(patchStatus("/api/v1/trips/" + tripId + "/manual-items/" + a,
                userToken, "{\"tripDayId\":" + day1 + ",\"position\":-5}")).isEqualTo(400);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/manual-items/" + a,
                otherToken, "{\"tripDayId\":" + day1 + ",\"position\":0}")).isEqualTo(404);
        assertThat(patchStatus("/api/v1/trips/" + tripId + "/manual-items/" + a,
                userToken, "{\"tripDayId\":99999999,\"position\":0}")).isEqualTo(404);
    }

    @Test
    @DisplayName("ручные позиции: список с сервера идёт в порядке position, а не вставки")
    void manualItemsListInPositionOrder() throws Exception {
        Long first = addManual(day1);
        Long second = addManual(day1);

        // Вторая создана позже (position 1) и переставляется в начало.
        patchJson("/api/v1/trips/" + tripId + "/manual-items/" + second,
                userToken, "{\"tripDayId\":" + day1 + ",\"position\":0}");

        JsonNode list = json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/manual-items")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn());
        assertThat(list.get(0).get("id").asLong())
                .as("первая строка ответа сервера - position 0, а не меньший id")
                .isEqualTo(second);
        assertThat(list.get(1).get("id").asLong()).isEqualTo(first);
    }

    // --- helpers ---

    private JsonNode tripJson() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn());
    }

    private Long addMeal(Long dayId) throws Exception {
        return addMeal(dayId, 0);
    }

    /** Блюдо с уникальным рецептом дня: нужно, чтобы сводку можно было различить по имени. */
    private Long addMeal(Long dayId, int recipeIndex) throws Exception {
        MvcResult r = mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mealType\":\"LUNCH\",\"recipeId\":" + recipeIds.get(recipeIndex) + "}"))
                .andExpect(status().isCreated())
                .andReturn();
        return json(r).get("id").asLong();
    }

    private static JsonNode menuForDate(JsonNode menu, String date) {
        for (JsonNode day : menu) {
            if (date.equals(day.get("dayDate").asText())) return day;
        }
        throw new AssertionError("day " + date + " not in /summary/menu");
    }

    private Long addManual(Long dayId) throws Exception {
        MvcResult r = mockMvc.perform(post("/api/v1/trips/" + tripId + "/manual-items")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ingredientId\":" + ingredientId + ",\"amount\":1,\"dayId\":" + dayId + "}"))
                .andExpect(status().isCreated())
                .andReturn();
        return json(r).get("id").asLong();
    }

    private JsonNode patchJson(String path, String token, String body) throws Exception {
        MvcResult r = mockMvc.perform(patch(path)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn();
        return json(r);
    }

    private int patchStatus(String path, String token, String body) throws Exception {
        return mockMvc.perform(patch(path)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn().getResponse().getStatus();
    }

    private JsonNode json(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static JsonNode dayOf(JsonNode trip, Long dayId) {
        for (JsonNode day : trip.get("days")) {
            if (day.get("id").asLong() == dayId) return day;
        }
        throw new AssertionError("day " + dayId + " not in response");
    }

    /**
     * id блюд дня РОВНО в порядке ответа сервера. Без самосортировки: иначе тест
     * не отличает «сервер отдал по position» от «сервер отдал как попало, а хелпер поправил».
     */
    private static List<Long> mealIdsInServerOrder(JsonNode day) {
        List<Long> out = new ArrayList<>();
        day.get("meals").forEach(m -> out.add(m.get("id").asLong()));
        return out;
    }

    /** Позиции в том же порядке, что отдал сервер. */
    private static List<Integer> positionsInServerOrder(JsonNode day) {
        List<Integer> out = new ArrayList<>();
        day.get("meals").forEach(m -> out.add(m.get("position").asInt()));
        return out;
    }
}

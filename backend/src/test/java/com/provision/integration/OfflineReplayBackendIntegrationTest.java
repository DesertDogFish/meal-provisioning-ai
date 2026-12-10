package com.provision.integration;

import com.provision.dto.recipe.RecipeRequest;
import com.provision.dto.trip.MealCompositionDtos.CompositionPatchRequest;
import com.provision.dto.trip.MealCompositionDtos.CompositionPutRequest;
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

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * tasks/offline-replay-backend.md шаги 2, 4, 5, 6: версии в GET, If-Match на PUT
 * и PATCH по ключам. Контракт: старые поля JSON сохраняются, добавляется version.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Offline replay backend contract (steps 2/4/5/6)")
class OfflineReplayBackendIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_offline"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String userToken;
    private Long tripId;
    private Long mealId;
    private Long ingredientA;
    private Long ingredientB;

    private String auth() { return "Bearer " + userToken; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "offline-user@test.com");
        String admin = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "offline-admin@test.com");
        ingredientA = ingredient(admin, "off-a", "OFF Гречка");
        ingredientB = ingredient(admin, "off-b", "OFF Соль");
        long recipeId = recipe(admin);
        tripId = trip();
        MvcResult meal = mockMvc.perform(post("/api/v1/trips/" + tripId + "/days/" + dayId() + "/meals")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new TripMealRequest(MealType.LUNCH, recipeId, null, 1))))
                .andExpect(status().isCreated()).andReturn();
        mealId = json(meal).get("id").asLong();
    }

    private Long ingredient(String admin, String code, String name) throws Exception {
        MvcResult r = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\",\"name\":\"" + name
                                + "\",\"unit\":\"KG\",\"category\":\"Зерновые\"}"))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private Long recipe(String admin) throws Exception {
        RecipeRequest request = new RecipeRequest("OFF Каша", MealType.LUNCH, "Каши", 10, 2, null,
                List.of(new RecipeRequest.RecipeIngredientItem(ingredientA, new BigDecimal("100"))));
        MvcResult r = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private Long trip() throws Exception {
        MvcResult r = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TripRequest(
                                "OFF Поход", LocalDate.now().plusDays(40), LocalDate.now().plusDays(42), 2, null))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private Long dayId() {
        return jdbc.queryForObject("SELECT id FROM trip_days WHERE trip_id = ? ORDER BY day_date LIMIT 1",
                Long.class, tripId);
    }

    private JsonNode json(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private String compositionPath() {
        return "/api/v1/trips/" + tripId + "/meals/" + mealId + "/composition";
    }

    private JsonNode getComposition() throws Exception {
        return json(mockMvc.perform(get(compositionPath()).header("Authorization", auth()))
                .andExpect(status().isOk()).andReturn());
    }

    private JsonNode putComposition(String ifMatch, CompositionPutRequest body) throws Exception {
        var req = put(compositionPath()).header("Authorization", auth())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body));
        if (ifMatch != null) req.header("If-Match", ifMatch);
        return json(mockMvc.perform(req).andExpect(status().isOk()).andReturn());
    }

    private CompositionPutRequest scaled(double ratio) {
        return new CompositionPutRequest(
                List.of(new CompositionPutRequest.ItemDto(ingredientA, "SCALED", null,
                        BigDecimal.valueOf(ratio))), null);
    }

    private JsonNode sendPatch(CompositionPatchRequest body) throws Exception {
        return json(mockMvc.perform(patch(compositionPath()).header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andReturn());
    }

    private JsonNode getBought() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/checklist-bought")
                        .header("Authorization", auth()))
                .andExpect(status().isOk()).andReturn());
    }

    private JsonNode getActual() throws Exception {
        return json(mockMvc.perform(get("/api/v1/trips/" + tripId + "/checklist-actual-qty")
                        .header("Authorization", auth()))
                .andExpect(status().isOk()).andReturn());
    }

    // ---------- step 2 ----------

    @Test @Order(1)
    @DisplayName("OR-01: GET composition/checklist/actual содержат version, старые поля на месте")
    void or01_getHasVersion() throws Exception {
        JsonNode comp = getComposition();
        assertThat(comp.has("version")).isTrue();
        // JacksonConfig пишет Long как строку — asLong() работает с обоими видами.
        assertThat(comp.get("version").asLong()).as("composition response: %s", comp).isEqualTo(0L);
        assertThat(comp.has("mealId")).isTrue();
        assertThat(comp.has("items")).isTrue();
        assertThat(comp.has("totals")).isTrue();

        // Пустые списки не несут version — проверяем после записи ниже.
        putComposition(String.valueOf(comp.get("version").asLong()), scaled(2));
        long expected = getComposition().get("version").asLong();
        assertThat(expected).isGreaterThan(comp.get("version").asLong());

        String boughtPath = "/api/v1/trips/" + tripId + "/checklist-bought";
        mockMvc.perform(put(boughtPath).header("Authorization", auth())
                        .header("If-Match", String.valueOf(expected))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"ingredientId\":" + ingredientA + ",\"neededStamp\":1000}]}"))
                .andExpect(status().isOk());
        JsonNode bought = getBought();
        assertThat(bought).hasSize(1);
        assertThat(bought.get(0).has("version")).isTrue();
        assertThat(bought.get(0).has("ingredientId")).isTrue();
        assertThat(bought.get(0).has("neededStamp")).isTrue();

        long boughtVersion = bought.get(0).get("version").asLong();
        String actualPath = "/api/v1/trips/" + tripId + "/checklist-actual-qty";
        mockMvc.perform(put(actualPath).header("Authorization", auth())
                        .header("If-Match", String.valueOf(boughtVersion))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"ingredientId\":" + ingredientA
                                + ",\"amount\":300,\"unit\":\"г\"}]}"))
                .andExpect(status().isOk());
        JsonNode actual = getActual();
        assertThat(actual).hasSize(1);
        assertThat(actual.get(0).has("version")).isTrue();
        assertThat(actual.get(0).get("version").asLong()).isGreaterThan(boughtVersion);
    }

    // ---------- step 4 ----------

    @Test @Order(2)
    @DisplayName("OR-02: PUT composition без If-Match работает (старый клиент); невалид — 400")
    void or02_missingOrInvalidIfMatch() throws Exception {
        long beforeVersion = getComposition().get("version").asLong();
        // Обратная совместимость: старый клиент без заголовка работает как раньше.
        mockMvc.perform(put(compositionPath()).header("Authorization", auth())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(scaled(2))))
                .andExpect(status().isOk());
        assertThat(getComposition().get("version").asLong()).isGreaterThan(beforeVersion);
        // Невалидный заголовок — всегда 400, набор не изменён.
        long afterLegacy = getComposition().get("version").asLong();
        mockMvc.perform(put(compositionPath()).header("Authorization", auth())
                        .header("If-Match", "not-a-number")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(scaled(2))))
                .andExpect(status().isBadRequest());
        assertThat(getComposition().get("version").asLong()).isEqualTo(afterLegacy);
    }

    @Test @Order(3)
    @DisplayName("OR-03: PUT composition с устаревшим If-Match — 412 VERSION_CONFLICT без записи")
    void or03_staleCompositionPut() throws Exception {
        long v = getComposition().get("version").asLong();
        putComposition(String.valueOf(v), scaled(2)); // успешная запись → v+1
        MvcResult stale = mockMvc.perform(put(compositionPath())
                        .header("Authorization", auth())
                        .header("If-Match", String.valueOf(v))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(scaled(3))))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.detail").value(
                        org.hamcrest.Matchers.containsString("VERSION_CONFLICT")))
                .andReturn();
        assertThat(stale.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Перечитайте", "VERSION_CONFLICT");
        assertThat(getComposition().get("version").asLong()).isGreaterThan(v);
    }

    @Test @Order(4)
    @DisplayName("OR-04: PUT composition с актуальным If-Match — 200, свежий GET с новой версией")
    void or04_successfulCompositionPut() throws Exception {
        JsonNode before = getComposition();
        JsonNode response = putComposition(String.valueOf(before.get("version").asLong()), scaled(2));
        assertThat(response.has("version")).isTrue();
        assertThat(response.get("version").asLong()).isGreaterThan(before.get("version").asLong());
        assertThat(getComposition().get("version").asLong())
                .isEqualTo(response.get("version").asLong());
    }

    // ---------- step 5 ----------

    @Test @Order(5)
    @DisplayName("OR-05: PUT checklist/actual с устаревшим If-Match — 412, набор не изменён")
    void or05_staleChecklistPut() throws Exception {
        String boughtPath = "/api/v1/trips/" + tripId + "/checklist-bought";
        String body = "{\"items\":[{\"ingredientId\":" + ingredientA + ",\"neededStamp\":1000}]}";
        mockMvc.perform(put(boughtPath).header("Authorization", auth())
                        .header("If-Match", "0")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isPreconditionFailed())
                .andExpect(jsonPath("$.detail").value(
                        org.hamcrest.Matchers.containsString("VERSION_CONFLICT")));
        assertThat(getBought()).isEmpty();

        String actualPath = "/api/v1/trips/" + tripId + "/checklist-actual-qty";
        mockMvc.perform(put(actualPath).header("Authorization", auth())
                        .header("If-Match", "0")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"items\":[{\"ingredientId\":" + ingredientA
                                + ",\"amount\":300,\"unit\":\"г\"}]}"))
                .andExpect(status().isPreconditionFailed());
        assertThat(getActual()).isEmpty();
    }

    // ---------- step 6 ----------

    @Test @Order(6)
    @DisplayName("OR-06: PATCH add/update/delete — применяется по ключу, ответ = свежий GET")
    void or06_patchOps() throws Exception {
        long v = getComposition().get("version").asLong();
        // add EXTRA
        JsonNode added = sendPatch(new CompositionPatchRequest(v, List.of(
                new CompositionPatchRequest.Op("add", ingredientB, null, null,
                        "EXTRA", new BigDecimal("200"), null))));
        assertThat(added.get("version").asLong()).isGreaterThan(v);
        assertThat(items(added)).anySatisfy(i -> assertThat(i.get("state").asText()).isEqualTo("EXTRA"));
        long v2 = added.get("version").asLong();

        // update EXTRA amount
        JsonNode updated = sendPatch(new CompositionPatchRequest(v2, List.of(
                new CompositionPatchRequest.Op("update", ingredientB, null, null,
                        "EXTRA", new BigDecimal("350"), null))));
        assertThat(items(updated)).anySatisfy(i -> assertThat(i.get("effectiveAmount").decimalValue())
                .isEqualByComparingTo("350"));
        long v3 = updated.get("version").asLong();

        // delete EXTRA — возврат к RECIPE/отсутствию правки
        JsonNode deleted = sendPatch(new CompositionPatchRequest(v3, List.of(
                new CompositionPatchRequest.Op("delete", ingredientB, null, null,
                        null, null, null))));
        assertThat(items(deleted)).noneSatisfy(i -> assertThat(i.get("state").asText()).isEqualTo("EXTRA"));
    }

    @Test @Order(7)
    @DisplayName("OR-07: PATCH с дублями ключей / самозаменой — 400")
    void or07_patchValidation() throws Exception {
        long v = getComposition().get("version").asLong();
        patchWithStatus(new CompositionPatchRequest(v, List.of(
                new CompositionPatchRequest.Op("add", ingredientB, null, null,
                        "EXTRA", new BigDecimal("1"), null),
                new CompositionPatchRequest.Op("add", ingredientB, null, null,
                        "EXTRA", new BigDecimal("2"), null))), 400);

        patchWithStatus(new CompositionPatchRequest(v, List.of(
                new CompositionPatchRequest.Op("add", null, ingredientA, ingredientA,
                        null, null, BigDecimal.ONE))), 400);
    }

    @Test @Order(8)
    @DisplayName("OR-08: PATCH с устаревшим version — 412; неизвестный ingredientId — 404")
    void or08_patchStaleAndNotFound() throws Exception {
        long v = getComposition().get("version").asLong();
        patchWithStatus(new CompositionPatchRequest(v - 1, List.of(
                new CompositionPatchRequest.Op("add", ingredientB, null, null,
                        "EXTRA", new BigDecimal("1"), null))), 412);

        patchWithStatus(new CompositionPatchRequest(v, List.of(
                new CompositionPatchRequest.Op("add", 99999999L, null, null,
                        "EXTRA", new BigDecimal("1"), null))), 404);
        assertThat(getComposition().get("version").asLong()).isEqualTo(v);
    }

    private JsonNode items(JsonNode composition) {
        return composition.get("items");
    }

    private void patchWithStatus(CompositionPatchRequest body, int status) {
        try {
            mockMvc.perform(patch(compositionPath()).header("Authorization", auth())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(body)))
                    .andExpect(status().is(status));
        } catch (Exception e) {
            throw new AssertionError("PATCH status " + status + " expected", e);
        }
    }
}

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k706: примерная цена закупки в API ({@code GET /trips/{id}/summary/shopping}).
 *
 * <p>Сценарий: поход с блюдом из сид-каталога; цены trip-scoped копий продуктов удалены,
 * поэтому «точной» цены нет. Пустая история → {@code estimated=true}, {@code estimatedTotal=0},
 * у позиций {@code avgUnitPrice=null}. Затем подкладываем три будущих среза цен (100/200/300)
 * → средняя 200: позиции помечены {@code estimated}, {@code avgUnitPrice=200},
 * {@code estimatedTotal > 0}, а {@code totalPlannedCost} не меняется (точные поля не подменяем).
 * Один продукт получает настоящую цену на дату похода → он точный, список остаётся приблизительным.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k706: estimated/estimatedTotal/avgUnitPrice в закупке")
class ShoppingEstimateIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_money_estimates"));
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
        token = TestUsers.registerUser(mockMvc, objectMapper, "k706-estimates@test.com");
        tripId = createTripWithMeal();
        copyIngredientIds = jdbc.queryForList(
                "SELECT id FROM ingredients WHERE trip_id = ? ORDER BY id", Long.class, tripId);
        assertThat(copyIngredientIds).as("trip-scoped копии продуктов").isNotEmpty();
        // Нет ни плановой цены, ни истории цен у копий: закупка не может быть точной.
        jdbc.update("DELETE FROM ingredient_prices WHERE ingredient_id = ANY (?)",
                (Object) copyIngredientIds.toArray(new Long[0]));
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private long createTripWithMeal() throws Exception {
        return createTripWithMeal("k706 поход");
    }

    private long createTripWithMeal(String name) throws Exception {
        long createdTripId;
        MvcResult tripResult = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of(
                                "name", name,
                                "startDate", "2026-06-01",
                                "endDate", "2026-06-02",
                                "defaultPeople", 2))))
                .andExpect(status().isCreated())
                .andReturn();
        createdTripId = json(tripResult).get("id").asLong();
        long dayId = json(tripResult).get("days").get(0).get("id").asLong();

        MvcResult recipes = mockMvc.perform(get("/api/v1/recipes")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode catalog = json(recipes);
        long recipeId = -1;
        for (JsonNode recipe : catalog) {
            if (recipe.get("ingredients").size() > 0) {
                recipeId = recipe.get("id").asLong();
                break;
            }
        }
        assertThat(recipeId).as("в сиде есть рецепт с составом").isPositive();

        mockMvc.perform(post("/api/v1/trips/" + createdTripId + "/days/" + dayId + "/meals")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of(
                                "mealType", "DINNER",
                                "recipeId", recipeId))))
                .andExpect(status().isCreated());
        return createdTripId;
    }

    private JsonNode shopping() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        return json(result);
    }

    private void insertPrice(long ingredientId, String price, String date) {
        jdbc.update("INSERT INTO ingredient_prices (ingredient_id, price_per_unit, effective_from, source) "
                        + "VALUES (?, ?, CAST(? AS DATE), 'MANUAL') ON CONFLICT DO NOTHING",
                ingredientId, new java.math.BigDecimal(price), date);
    }

    @Test
    @DisplayName("пустая история цен: estimated=true, estimatedTotal=0, avgUnitPrice=null")
    void emptyHistory() throws Exception {
        JsonNode body = shopping();

        assertThat(body.get("estimated").asBoolean()).isTrue();
        assertThat(body.get("estimatedTotal").decimalValue()).isEqualByComparingTo("0");
        assertThat(body.get("totalPlannedCost").decimalValue()).isEqualByComparingTo("0");
        assertThat(body.get("hasMissingPrices").asBoolean()).isTrue();
        assertThat(body.get("items").size()).isPositive();
        for (JsonNode item : body.get("items")) {
            assertThat(item.get("estimated").asBoolean()).isFalse();
            assertThat(item.get("avgUnitPrice").isNull()).isTrue();
        }
    }

    @Test
    @DisplayName("есть история цен: позиции оцениваются по средней (3 среза → 200)")
    void averagePriceEstimate() throws Exception {
        for (Long id : copyIngredientIds) {
            insertPrice(id, "100.00", "2030-01-01");
            insertPrice(id, "200.00", "2030-01-02");
            insertPrice(id, "300.00", "2030-01-03");
        }

        JsonNode body = shopping();
        assertThat(body.get("estimated").asBoolean()).isTrue();
        assertThat(body.get("totalPlannedCost").decimalValue()).isEqualByComparingTo("0");
        assertThat(body.get("estimatedTotal").decimalValue()).isGreaterThan(java.math.BigDecimal.ZERO);
        for (JsonNode item : body.get("items")) {
            assertThat(item.get("estimated").asBoolean()).isTrue();
            assertThat(item.get("avgUnitPrice").decimalValue()).isEqualByComparingTo("200.00");
            assertThat(item.get("plannedCost").isNull()).isTrue();
        }
    }

    @Test
    @DisplayName("смешанный список: один продукт с ценой точный, остальные — оценка")
    void mixedList() throws Exception {
        for (Long id : copyIngredientIds) {
            insertPrice(id, "100.00", "2030-01-01");
            insertPrice(id, "200.00", "2030-01-02");
            insertPrice(id, "300.00", "2030-01-03");
        }
        long pricedId = copyIngredientIds.get(0);
        insertPrice(pricedId, "50.00", "2026-01-01");

        JsonNode body = shopping();
        assertThat(body.get("estimated").asBoolean()).isTrue();

        boolean exactFound = false;
        boolean estimatedFound = false;
        for (JsonNode item : body.get("items")) {
            if (item.get("ingredientId").asLong() == pricedId) {
                exactFound = true;
                assertThat(item.get("estimated").asBoolean()).isFalse();
                assertThat(item.get("hasPlannedPrice").asBoolean()).isTrue();
                assertThat(item.get("plannedCost").decimalValue())
                        .isGreaterThan(java.math.BigDecimal.ZERO);
            } else if (item.get("estimated").asBoolean()) {
                estimatedFound = true;
                assertThat(item.get("avgUnitPrice").decimalValue()).isEqualByComparingTo("200.00");
            }
        }
        assertThat(exactFound).as("позиция с ценой").isTrue();
        assertThat(estimatedFound).as("хотя бы одна оценённая позиция").isTrue();
        assertThat(body.get("estimatedTotal").decimalValue())
                .isGreaterThan(body.get("totalPlannedCost").decimalValue());
    }

    @Test
    @DisplayName("по дням: estimated и estimatedTotal тоже приходят")
    void byDaysCarriesEstimate() throws Exception {        for (Long id : copyIngredientIds) {
            insertPrice(id, "200.00", "2030-01-01");
        }
        MvcResult result = mockMvc.perform(get("/api/v1/trips/" + tripId + "/summary/shopping/by-days")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode days = json(result);
        assertThat(days.size()).isPositive();
        int daysWithItems = 0;
        for (JsonNode day : days) {
            if (day.get("items").size() == 0) {
                continue; // у пустого дня нет ни цены, ни оценки
            }
            daysWithItems++;
            assertThat(day.get("estimated").asBoolean()).isTrue();
            assertThat(day.get("estimatedTotal").decimalValue())
                    .isGreaterThan(java.math.BigDecimal.ZERO);
        }
        assertThat(daysWithItems).as("дни с позициями закупки").isPositive();
    }

    // ===== k1644 п.4: средняя цена продукта из ВВЕДЁННЫХ пользователем чеков =====

    private long globalProductIdOfCopy(long copyId) {
        Long globalId = jdbc.queryForObject(
                "SELECT snapshot_of FROM ingredients WHERE id = ?", Long.class, copyId);
        assertThat(globalId).as("у trip-scoped копии есть snapshot_of").isNotNull();
        return globalId;
    }

    /** Вводит чек («фактическую цену») в ДРУГОМ походе пользователя по тому же продукту. */
    private void enterCheckInOtherTrip(long otherTripId, long globalProductId, String price) throws Exception {
        Long copyId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE trip_id = ? AND snapshot_of = ?",
                Long.class, otherTripId, globalProductId);
        assertThat(copyId).as("копия продукта в походе %s", otherTripId).isNotNull();
        mockMvc.perform(put("/api/v1/trips/" + otherTripId + "/price-overrides/" + copyId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of("actualPrice", price))))
                .andExpect(status().isOk());
    }

    private JsonNode itemOf(JsonNode body, long ingredientId) {
        for (JsonNode item : body.get("items")) {
            if (item.get("ingredientId").asLong() == ingredientId) {
                return item;
            }
        }
        throw new AssertionError("в закупке нет позиции " + ingredientId);
    }

    @Test
    @DisplayName("k1644: медиана введённых чеков важнее каталожной истории (400/500 → 450)")
    void userEnteredMedianCorrectsBasePrice() throws Exception {
        long copyId = copyIngredientIds.get(0);
        long globalProductId = globalProductIdOfCopy(copyId);
        long trip2 = createTripWithMeal("k1644 чеки 1");
        long trip3 = createTripWithMeal("k1644 чеки 2");
        enterCheckInOtherTrip(trip2, globalProductId, "400.00");
        enterCheckInOtherTrip(trip3, globalProductId, "500.00");
        // каталожная история есть — но она уступает фактически введённым чекам
        insertPrice(copyId, "100.00", "2030-01-01");
        insertPrice(copyId, "200.00", "2030-01-02");

        JsonNode body = shopping();
        JsonNode item = itemOf(body, copyId);
        assertThat(item.get("avgUnitPrice").decimalValue()).isEqualByComparingTo("450.00");
        assertThat(item.get("estimated").asBoolean()).isTrue();
        assertThat(item.get("hasPlannedPrice").asBoolean()).isFalse();
        // точные поля по-прежнему не подменяются
        assertThat(body.get("totalPlannedCost").decimalValue()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("k1644: введённый чек ЭТОГО похода главнее медианы — позиция точная")
    void ownCheckWinsOverMedian() throws Exception {
        long copyId = copyIngredientIds.get(0);
        long globalProductId = globalProductIdOfCopy(copyId);
        long trip2 = createTripWithMeal("k1644 чеки 1");
        enterCheckInOtherTrip(trip2, globalProductId, "400.00");
        // чек в текущем походе: 700 ₽ за единицу → медиана не применяется вовсе
        mockMvc.perform(put("/api/v1/trips/" + tripId + "/price-overrides/" + copyId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(java.util.Map.of("actualPrice", "700.00"))))
                .andExpect(status().isOk());

        JsonNode body = shopping();
        JsonNode item = itemOf(body, copyId);
        assertThat(item.get("estimated").asBoolean()).isFalse();
        assertThat(item.get("avgUnitPrice").isNull()).isTrue();
        assertThat(item.get("actualUnitPrice").decimalValue()).isEqualByComparingTo("700.00");
        assertThat(item.get("actualCost").decimalValue()).isGreaterThan(java.math.BigDecimal.ZERO);
    }
}

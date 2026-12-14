package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.provision.dto.trip.TripRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Общая основа интеграционных тестов чеклиста похода: пользователи, поход,
 * продукты и чтение версии для If-Match. Классы задают свои пути и DTO.
 */
abstract class ChecklistIntegrationTestSupport {

    @Autowired
    protected MockMvc mockMvc;
    @Autowired
    protected ObjectMapper objectMapper;
    @Autowired
    protected org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired
    protected org.flywaydb.core.Flyway flyway;

    protected static String userToken;
    protected static String otherToken;
    protected static String adminToken;
    protected static Long tripId;
    protected static Long ingredientA;
    protected static Long ingredientB;

    protected String auth(String token) {
        return "Bearer " + token;
    }

    /** Пользователи, два продукта и поход; префикс различает почты классов. */
    protected void seedChecklist(
            String prefix, String tripName, String ingredientAName, String ingredientBName) throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        userToken = TestUsers.registerUser(mockMvc, objectMapper, prefix + "-user@test.com");
        otherToken = TestUsers.registerUser(mockMvc, objectMapper, prefix + "-other@test.com");
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, prefix + "-admin@test.com");

        ingredientA = createIngredient(prefix + "-a", ingredientAName);
        ingredientB = createIngredient(prefix + "-b", ingredientBName);

        MvcResult tripRes = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", auth(userToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TripRequest(
                                tripName, LocalDate.now().plusDays(50), LocalDate.now().plusDays(52), 2, null))))
                .andExpect(status().isCreated())
                .andReturn();
        tripId = objectMapper.readTree(tripRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();
    }

    protected Long createIngredient(String code, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\",\"name\":\"" + name
                                + "\",\"unit\":\"KG\",\"category\":\"Зерновые\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();
    }

    /** Версия набора для If-Match (шаг 4/5 задачи offline-replay-backend). */
    protected long currentVersion() {
        Long version = jdbc.queryForObject("SELECT coalesce(version, 0) FROM trips WHERE id = ?",
                Long.class, tripId);
        return version == null ? 0L : version;
    }

    protected JsonNode putChecklist(String path, Object body) throws Exception {
        MvcResult result = mockMvc.perform(put(path)
                        .header("Authorization", auth(userToken))
                        .header("If-Match", String.valueOf(currentVersion()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    protected JsonNode getChecklist(String path) throws Exception {
        MvcResult result = mockMvc.perform(get(path)
                        .header("Authorization", auth(userToken)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }
}

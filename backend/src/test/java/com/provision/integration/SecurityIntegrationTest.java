package com.provision.integration;
import java.nio.charset.StandardCharsets;

import tools.jackson.databind.ObjectMapper;
import com.provision.dto.auth.LoginRequest;
import com.provision.dto.auth.RegisterRequest;
import com.provision.dto.trip.TripRequest;
import com.provision.entity.User;
import com.provision.entity.UserRole;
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

import java.time.LocalDate;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Integration tests for security and access control
 * SEC-01 through SEC-06
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Security Integration Tests")
class SecurityIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_sec"));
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

    private String userToken;
    private String adminToken;
    private Long userTripId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);

        userToken = TestUsers.registerUser(mockMvc, objectMapper, "user@test.com");

        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "admin@test.com");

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
        userTripId = Long.valueOf(tripData.get("id").toString());
    }

    @Test
    @Order(1)
    @DisplayName("SEC-01: USER cannot access admin endpoints")
    void sec01_userCannotAccessAdmin() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test\",\"unit\":\"KG\",\"category\":\"Test\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(2)
    @DisplayName("SEC-02: USER cannot access other user's trips")
    void sec02_userCannotAccessOtherTrips() throws Exception {
        String user2Token = TestUsers.registerUser(mockMvc, objectMapper, "user2@test.com");

        mockMvc.perform(get("/api/v1/trips/" + userTripId)
                        .header("Authorization", "Bearer " + user2Token))
                .andExpect(status().isNotFound());
    }

    @Test
    @Order(3)
    @DisplayName("SEC-03: USER cannot delete other user's trips")
    void sec03_userCannotDeleteOtherTrips() throws Exception {
        String user2Token = TestUsers.registerUser(mockMvc, objectMapper, "user2@test.com");

        mockMvc.perform(delete("/api/v1/trips/" + userTripId)
                        .header("Authorization", "Bearer " + user2Token))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/v1/trips/" + userTripId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk());
    }

    @Test
    @Order(4)
    @DisplayName("SEC-04: USER cannot modify other user's trip days/meals")
    void sec04_userCannotModifyOtherTrips() throws Exception {
        String user2Token = TestUsers.registerUser(mockMvc, objectMapper, "user2@test.com");

        mockMvc.perform(put("/api/v1/trips/" + userTripId + "/days/1")
                        .header("Authorization", "Bearer " + user2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"peopleOverride\":5}"))
                .andExpect(status().isNotFound());
    }

    @Test
    @Order(5)
    @DisplayName("SEC-05: Role from token only, not from request body")
    void sec05_roleFromTokenOnly() throws Exception {
        mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test\",\"unit\":\"KG\",\"category\":\"Test\",\"role\":\"ADMIN\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(6)
    @DisplayName("SEC-06: Invalid JWT signature returns 401")
    void sec06_invalidJwtSignature() throws Exception {
        // nosemgrep: generic.secrets.security.detected-jwt-token.detected-jwt-token -- тестовый битый JWT для проверки 401, не секрет
        String invalidToken = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.invalid_signature";

        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + invalidToken))
                .andExpect(status().isUnauthorized());
    }
}

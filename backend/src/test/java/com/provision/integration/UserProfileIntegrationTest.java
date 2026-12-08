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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k884: {@code PATCH /api/v1/users/me} и {@code POST /api/v1/users/me/password}.
 *
 * <p>Проверяем не «эндпоинт отвечает 200», а контракт настроек: переданные поля
 * меняются, остальные нет; чужой профиль править нельзя (id берётся из токена);
 * неверный текущий пароль — 401 и хэш не меняется; слабый новый — 400; после смены
 * старый пароль не пускает, а выданные токены продолжают работать (осознанно).</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k884: профиль и смена пароля")
class UserProfileIntegrationTest {

    private static final String EMAIL = "k884-profile@test.com";
    private static final String OLD_PASSWORD = TestUsers.PASSWORD; // password123
    private static final String NEW_PASSWORD = "newPassword456";

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_user_profile"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, EMAIL);
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private MvcResult patchProfile(Map<String, Object> payload) throws Exception {
        return mockMvc.perform(patch("/api/v1/users/me")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(payload)))
                .andReturn();
    }

    private MvcResult changePassword(Map<String, Object> payload) throws Exception {
        return mockMvc.perform(post("/api/v1/users/me/password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(payload)))
                .andReturn();
    }

    private int loginStatus(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("email", email, "password", password))))
                .andReturn().getResponse().getStatus();
    }

    private String hash() {
        return jdbc.queryForObject("SELECT password_hash FROM users WHERE email = ?", String.class, EMAIL);
    }

    // ---------- профиль ----------

    @Test
    @DisplayName("PATCH: переданные поля меняются, остальные остаются как были")
    void patchUpdatesOnlyProvidedFields() throws Exception {
        String beforeLastName = jdbc.queryForObject(
                "SELECT last_name FROM users WHERE email = ?", String.class, EMAIL);

        MvcResult result = patchProfile(Map.of("firstName", "Иван"));

        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode profile = body(result);
        assertThat(profile.get("firstName").asText()).isEqualTo("Иван");
        assertThat(profile.get("lastName").asText()).isEqualTo(beforeLastName);
        assertThat(profile.get("email").asText()).isEqualTo(EMAIL);
        assertThat(jdbc.queryForObject(
                "SELECT first_name FROM users WHERE email = ?", String.class, EMAIL)).isEqualTo("Иван");
    }

    @Test
    @DisplayName("PATCH: валидное имя с дефисом и апострофом принимается")
    void patchAcceptsHyphenAndApostrophe() throws Exception {
        MvcResult result = patchProfile(Map.of("firstName", "Анна-Мария", "lastName", "О'Коннор"));

        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode profile = body(result);
        assertThat(profile.get("firstName").asText()).isEqualTo("Анна-Мария");
        assertThat(profile.get("lastName").asText()).isEqualTo("О'Коннор");
    }

    @Test
    @DisplayName("PATCH: цифра в имени, короткое имя и пустое тело — 400")
    void patchRejectsInvalidNames() throws Exception {
        assertThat(patchProfile(Map.of("firstName", "Ив4н")).getResponse().getStatus())
                .as("цифры в имени").isEqualTo(400);
        assertThat(patchProfile(Map.of("firstName", "А")).getResponse().getStatus())
                .as("короче 2 символов").isEqualTo(400);
        assertThat(patchProfile(Map.of()).getResponse().getStatus())
                .as("нечего менять").isEqualTo(400);

        assertThat(jdbc.queryForObject(
                "SELECT first_name FROM users WHERE email = ?", String.class, EMAIL))
                .as("отклонённые запросы ничего не меняют").isEqualTo("Test");
    }

    @Test
    @DisplayName("PATCH без токена — 401")
    void patchRequiresAuth() throws Exception {
        mockMvc.perform(patch("/api/v1/users/me")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("firstName", "Иван"))))
                .andExpect(status().isUnauthorized());
    }

    // ---------- пароль ----------

    @Test
    @DisplayName("успешная смена: 204, новый пароль пускает, старый — 401")
    void changesPassword() throws Exception {
        String before = hash();

        MvcResult result = changePassword(Map.of(
                "currentPassword", OLD_PASSWORD, "newPassword", NEW_PASSWORD));

        assertThat(result.getResponse().getStatus()).isEqualTo(204);
        assertThat(hash()).isNotEqualTo(before);
        assertThat(loginStatus(EMAIL, NEW_PASSWORD)).as("новый пароль").isEqualTo(200);
        assertThat(loginStatus(EMAIL, OLD_PASSWORD)).as("старый пароль").isEqualTo(401);
    }

    @Test
    @DisplayName("неверный текущий пароль: 401, хэш не меняется, старый вход работает")
    void rejectsWrongCurrentPassword() throws Exception {
        String before = hash();

        MvcResult result = changePassword(Map.of(
                "currentPassword", "not-my-password", "newPassword", NEW_PASSWORD));

        assertThat(result.getResponse().getStatus()).isEqualTo(401);
        assertThat(hash()).isEqualTo(before);
        assertThat(loginStatus(EMAIL, OLD_PASSWORD)).isEqualTo(200);
        assertThat(loginStatus(EMAIL, NEW_PASSWORD)).isEqualTo(401);
    }

    @Test
    @DisplayName("слабый новый пароль (короче 8) — 400, хэш не меняется")
    void rejectsWeakPassword() throws Exception {
        String before = hash();

        MvcResult result = changePassword(Map.of(
                "currentPassword", OLD_PASSWORD, "newPassword", "short7"));

        assertThat(result.getResponse().getStatus()).isEqualTo(400);
        assertThat(hash()).isEqualTo(before);
        assertThat(loginStatus(EMAIL, OLD_PASSWORD)).isEqualTo(200);
    }

    @Test
    @DisplayName("новый пароль совпадает с текущим — 400")
    void rejectsSamePassword() throws Exception {
        String before = hash();

        MvcResult result = changePassword(Map.of(
                "currentPassword", OLD_PASSWORD, "newPassword", OLD_PASSWORD));

        assertThat(result.getResponse().getStatus()).isEqualTo(400);
        assertThat(hash()).isEqualTo(before);
    }

    @Test
    @DisplayName("после смены выданные токены продолжают работать (инвалидации нет)")
    void tokensStayValidAfterPasswordChange() throws Exception {
        assertThat(changePassword(Map.of(
                "currentPassword", OLD_PASSWORD, "newPassword", NEW_PASSWORD))
                .getResponse().getStatus()).isEqualTo(204);

        mockMvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("смена пароля без токена — 401")
    void passwordRequiresAuth() throws Exception {
        mockMvc.perform(post("/api/v1/users/me/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("currentPassword", OLD_PASSWORD,
                                "newPassword", NEW_PASSWORD))))
                .andExpect(status().isUnauthorized());
    }
}

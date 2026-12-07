package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.service.CatalogSyncService;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача offline-first-mobile, подзадача 2: дельта-синхронизация каталога.
 *
 * DS-01: версия отдаётся и не пустая.
 * DS-02: полная выдача без `since`.
 * DS-03: дельта после правки содержит ТОЛЬКО изменённую запись.
 * DS-04: удаление приходит в дельте (soft-delete), а не исчезает молча.
 * DS-05: битая версия → полная выдача, а не падение.
 * DS-06: версия растёт после изменения.
 * DS-07: без токена доступа нет.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Дельта-синхронизация каталога (offline-first-mobile п.2)")
class CatalogSyncTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_catalog_sync"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private CatalogSyncService catalogSyncService;

    private static String adminToken;
    private static String userToken;

    private String auth(String t) { return "Bearer " + t; }

    private JsonNode getJson(String path, String token) throws Exception {
        var res = mockMvc.perform(get(path).header("Authorization", auth(token)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "cat@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "cat-user@test.com");
    }

    @Test
    @Order(1)
    @DisplayName("DS-01: версия каталога отдаётся")
    void ds01_version() throws Exception {
        JsonNode v = getJson("/api/v1/catalog/version", userToken);
        assertThat(v.path("recipesCount").asInt()).isGreaterThan(0);
        assertThat(v.path("ingredientsCount").asInt()).isGreaterThan(0);
        assertThat(v.path("version").asText()).isNotEmpty();
    }

    @Test
    @Order(2)
    @DisplayName("DS-02: полная выдача без since помечена full")
    void ds02_full() throws Exception {
        JsonNode c = getJson("/api/v1/catalog/changes", userToken);
        assertThat(c.path("full").asBoolean()).isTrue();
        assertThat(c.path("recipes").size()).isGreaterThan(0);
        assertThat(c.path("ingredients").size()).isGreaterThan(0);
        // состав заполнен — без него локальный рецепт бесполезен
        assertThat(c.path("recipes").get(0).path("ingredients").isArray()).isTrue();
    }

    @Test
    @Order(3)
    @DisplayName("DS-03: дельта содержит только изменённую запись")
    void ds03_deltaOnly() throws Exception {
        // ПОЧЕМУ ТАК. Сид-миграции ставят updated_at в момент накатки, и пять
        // продуктов делят ОДНУ метку времени (проверено запросом: одна
        // миллисекунда на 5 строк). Версия = max(updated_at), то есть ровно эта
        // метка. Правка после неё сдвигает max, но пять сидов остаются на
        // прежней — и честно попадают в «изменено с этой версии».
        //
        // Поэтому сначала фиксируем базу: сдвигаем ВСЕ сид-строки в прошлое,
        // затем берём версию — и только потом правим один продукт. Так тест
        // проверяет то, что должен: «правка одной записи даёт одну запись».
        jdbc.update("UPDATE ingredients SET updated_at = updated_at - interval '1 day' "
                + "WHERE trip_id IS NULL");
        jdbc.update("UPDATE recipes SET updated_at = updated_at - interval '1 day'");

        String version = getJson("/api/v1/catalog/version", userToken).path("version").asText();
        Thread.sleep(50);

        Long ingId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 1", Long.class);
        catalogSyncService.touchIngredient(ingId, new BigDecimal("321"));

        JsonNode c = getJson("/api/v1/catalog/changes?since=" + version, userToken);
        assertThat(c.path("full").asBoolean()).isFalse();

        // Диагностика в сообщении: если снова не 1, сразу видно, что пришло.
        StringBuilder got = new StringBuilder("since=" + version + " → ");
        for (JsonNode n : c.path("ingredients")) {
            got.append(n.path("id").asLong()).append("@").append(n.path("updatedAt").asText()).append(" ");
        }
        assertThat(c.path("ingredients").size()).as(got.toString()).isEqualTo(1);
        assertThat(c.path("ingredients").get(0).path("id").asLong()).isEqualTo(ingId);
    }

    @Test
    @Order(4)
    @DisplayName("DS-04: удаление приходит в дельте, а не исчезает молча")
    void ds04_softDelete() throws Exception {
        String version = getJson("/api/v1/catalog/version", userToken).path("version").asText();
        Thread.sleep(20);

        Long ingId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id DESC LIMIT 1", Long.class);
        jdbc.update("UPDATE ingredients SET deleted_at = now(), updated_at = now() WHERE id = ?", ingId);

        JsonNode c = getJson("/api/v1/catalog/changes?since=" + version, userToken);
        JsonNode deleted = null;
        for (JsonNode n : c.path("ingredients")) {
            if (n.path("id").asLong() == ingId) { deleted = n; break; }
        }
        // Без soft-delete клиент не узнал бы об удалении никогда.
        assertThat(deleted).isNotNull();
        assertThat(deleted.path("deletedAt").isNull()).isFalse();
    }

    @Test
    @Order(5)
    @DisplayName("DS-05: битая версия → полная выдача, не падение")
    void ds05_brokenVersion() throws Exception {
        JsonNode c = getJson("/api/v1/catalog/changes?since=не-дата", userToken);
        assertThat(c.path("full").asBoolean()).isTrue();
        assertThat(c.path("recipes").size()).isGreaterThan(0);
    }

    @Test
    @Order(6)
    @DisplayName("DS-06: версия растёт после изменения")
    void ds06_versionGrows() throws Exception {
        String before = getJson("/api/v1/catalog/version", userToken).path("version").asText();
        Thread.sleep(20);

        Long ingId = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 1", Long.class);
        catalogSyncService.touchIngredient(ingId, new BigDecimal("111"));

        String after = getJson("/api/v1/catalog/version", userToken).path("version").asText();
        assertThat(after).isNotEqualTo(before);
    }

    @Test
    @Order(7)
    @DisplayName("DS-07: без токена доступа нет")
    void ds07_requiresAuth() throws Exception {
        mockMvc.perform(get("/api/v1/catalog/version"))
                .andExpect(status().isUnauthorized());
    }
}

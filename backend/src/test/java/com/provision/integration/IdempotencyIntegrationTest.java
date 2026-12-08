package com.provision.integration;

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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k939: дедупликация mutation по {@code Idempotency-Key}.
 *
 * <p>Проверяем ровно те свойства, ради которых это делалось: повтор POST не создаёт
 * вторую запись, повтор PUT не применяет правку дважды, разные ключи — разные операции,
 * просроченный ключ выполняется заново, конкурентная пара не дублирует операцию,
 * ошибка не «залипает» на TTL, а переиспользование ключа на другом пути отклоняется.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k939: идемпотентность mutation")
class IdempotencyIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_idempotency"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
        // В тестах первый запрос выполняется миллисекунды; 5 с — с запасом на прогрев.
        registry.add("app.idempotency.max-wait-ms", () -> "5000");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "k939-idem@test.com");
    }

    private String tripBody(String name) throws Exception {
        return objectMapper.writeValueAsString(Map.of(
                "name", name,
                "startDate", "2026-06-01",
                "endDate", "2026-06-02",
                "defaultPeople", 2));
    }

    private MockHttpServletRequestBuilder createTrip(String key, String name) throws Exception {
        MockHttpServletRequestBuilder b = post("/api/v1/trips")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(tripBody(name));
        return key == null ? b : b.header("Idempotency-Key", key);
    }

    private long tripCount() {
        return jdbc.queryForObject("SELECT count(*) FROM trips", Long.class);
    }

    private long idempotencyRows() {
        return jdbc.queryForObject("SELECT count(*) FROM idempotency_keys", Long.class);
    }

    @Test
    @DisplayName("двойной POST с одним ключом → одна запись и одинаковый ответ")
    void doublePostCreatesOneTrip() throws Exception {
        MvcResult first = mockMvc.perform(createTrip("k939-create-1", "Поход"))
                .andExpect(status().isCreated()).andReturn();
        MvcResult second = mockMvc.perform(createTrip("k939-create-1", "Поход"))
                .andExpect(status().isCreated()).andReturn();

        assertThat(tripCount()).as("вторая запись не создана").isEqualTo(1L);
        assertThat(idempotencyRows()).isEqualTo(1L);
        String bodyFirst = first.getResponse().getContentAsString(StandardCharsets.UTF_8);
        String bodySecond = second.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(bodySecond).as("повтор получил тот же ответ").isEqualTo(bodyFirst);
        assertThat(objectMapper.readTree(bodySecond).get("id").asLong())
                .isEqualTo(objectMapper.readTree(bodyFirst).get("id").asLong());
    }

    @Test
    @DisplayName("разные ключи → две операции")
    void differentKeysCreateTwoTrips() throws Exception {
        mockMvc.perform(createTrip("k939-a", "Поход A")).andExpect(status().isCreated());
        mockMvc.perform(createTrip("k939-b", "Поход B")).andExpect(status().isCreated());

        assertThat(tripCount()).isEqualTo(2L);
        assertThat(idempotencyRows()).isEqualTo(2L);
    }

    @Test
    @DisplayName("повторный PUT с тем же ключом применяет правку один раз")
    void repeatedPutAppliesOnce() throws Exception {
        MvcResult created = mockMvc.perform(createTrip("k939-put-create", "Старое имя"))
                .andExpect(status().isCreated()).andReturn();
        long tripId = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        MockHttpServletRequestBuilder update = put("/api/v1/trips/" + tripId)
                .header("Authorization", "Bearer " + token)
                .header("Idempotency-Key", "k939-put-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(tripBody("Новое имя"));

        mockMvc.perform(update).andExpect(status().isOk());
        // Второй раз — даже с другим «телом»: ключ уже означает ту же операцию.
        mockMvc.perform(put("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token)
                        .header("Idempotency-Key", "k939-put-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tripBody("Ещё одно имя")))
                .andExpect(status().isOk());

        assertThat(jdbc.queryForObject("SELECT name FROM trips WHERE id = ?", String.class, tripId))
                .as("второй PUT не применился").isEqualTo("Новое имя");
        assertThat(idempotencyRows()).isEqualTo(2L);
    }

    @Test
    @DisplayName("просроченный ключ выполняется заново")
    void expiredKeyRunsAgain() throws Exception {
        mockMvc.perform(createTrip("k939-ttl", "Первый")).andExpect(status().isCreated());
        assertThat(tripCount()).isEqualTo(1L);

        jdbc.update("UPDATE idempotency_keys SET expires_at = now() - interval '1 minute' "
                + "WHERE key = 'k939-ttl'");

        mockMvc.perform(createTrip("k939-ttl", "Первый")).andExpect(status().isCreated());
        assertThat(tripCount()).as("после TTL операция выполнилась снова").isEqualTo(2L);
    }

    @Test
    @DisplayName("гонка: два параллельных запроса с одним ключом → одна операция")
    void concurrentRequestsDoNotDuplicate() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Integer>> futures = List.of(
                    pool.submit(() -> { start.await(); return mockMvc.perform(createTrip("k939-race", "Гонка"))
                            .andReturn().getResponse().getStatus(); }),
                    pool.submit(() -> { start.await(); return mockMvc.perform(createTrip("k939-race", "Гонка"))
                            .andReturn().getResponse().getStatus(); }));
            start.countDown();
            List<Integer> statuses = List.of(futures.get(0).get(), futures.get(1).get());

            assertThat(tripCount()).as("операция выполнена ровно один раз").isEqualTo(1L);
            assertThat(statuses).as("оба запроса получили успешный ответ")
                    .allMatch(s -> s >= 200 && s < 300);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    @DisplayName("ключ на другом пути/методе → 422 (не подменяем ответ чужой операцией)")
    void keyReusedOnOtherPathIsRejected() throws Exception {
        MvcResult created = mockMvc.perform(createTrip("k939-reuse", "Первый"))
                .andExpect(status().isCreated()).andReturn();
        long tripId = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        mockMvc.perform(put("/api/v1/trips/" + tripId)
                        .header("Authorization", "Bearer " + token)
                        .header("Idempotency-Key", "k939-reuse")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(tripBody("Другой путь")))
                .andExpect(status().isUnprocessableEntity());
    }

    @Test
    @DisplayName("ошибка не кэшируется: два 400 с одним ключом, строка не остаётся")
    void errorIsNotCached() throws Exception {
        String invalid = objectMapper.writeValueAsString(Map.of(
                "startDate", "2026-06-01", "endDate", "2026-06-02", "defaultPeople", 2));

        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/v1/trips")
                            .header("Authorization", "Bearer " + token)
                            .header("Idempotency-Key", "k939-error")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(invalid))
                    .andExpect(status().isBadRequest());
        }
        assertThat(idempotencyRows()).as("неуспешный ответ снял захват").isZero();
    }

    @Test
    @DisplayName("без заголовка поведение прежнее: два POST → две записи")
    void withoutKeyEverythingWorksAsBefore() throws Exception {
        mockMvc.perform(createTrip(null, "Без ключа 1")).andExpect(status().isCreated());
        mockMvc.perform(createTrip(null, "Без ключа 2")).andExpect(status().isCreated());

        assertThat(tripCount()).isEqualTo(2L);
        assertThat(idempotencyRows()).isZero();
    }

    @Test
    @DisplayName("ответ 204 (удаление) тоже повторяется без операции")
    void deleteReplay() throws Exception {
        MvcResult created = mockMvc.perform(createTrip("k939-del-create", "Удалить"))
                .andExpect(status().isCreated()).andReturn();
        long tripId = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        for (int i = 0; i < 2; i++) {
            MvcResult r = mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .delete("/api/v1/trips/" + tripId)
                            .header("Authorization", "Bearer " + token)
                            .header("Idempotency-Key", "k939-del"))
                    .andReturn();
            assertThat(r.getResponse().getStatus()).isIn(204, 200);
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM trips WHERE id = ?", Long.class, tripId))
                .isZero();
    }
}

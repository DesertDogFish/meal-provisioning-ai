package com.provision.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P1-1 (аудит 2026-12): число SQL на GET /trips не должно расти с числом походов.
 * Прогресс карточек считается на сервере; до фикса было +4 запроса на каждый поход.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
class TripsListQueryCountTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_trips_qcount"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
        registry.add("spring.jpa.properties.hibernate.generate_statistics", () -> "true");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private EntityManagerFactory entityManagerFactory;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "qcount-trips@test.com");
        statistics().clear();
    }

    private Statistics statistics() {
        return entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    }

    private void createTrip(String name) throws Exception {
        mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + name + "\",\"startDate\":\"2026-06-01\","
                                + "\"endDate\":\"2026-06-03\",\"defaultPeople\":2}"))
                .andExpect(status().isCreated());
    }

    private long queriesForList() throws Exception {
        statistics().clear();
        mockMvc.perform(get("/api/v1/trips").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        return statistics().getPrepareStatementCount();
    }

    /**
     * P1-1 (аудит 2026-12, п.1 решения): клиент, которому прогресс карточек не нужен,
     * может попросить {@code withProgress=false} — прогресс не считается вовсе.
     * Контракт ответа не меняется (поле остаётся, значение null).
     */
    @Test
    @DisplayName("withProgress=false: прогресс = null и SQL-запросов меньше")
    void withProgressFalseSkipsProgressComputation() throws Exception {
        createTrip("Trip A");
        createTrip("Trip B");

        statistics().clear();
        MvcResult withProgress = mockMvc.perform(get("/api/v1/trips").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        long withProgressSql = statistics().getPrepareStatementCount();
        String bodyWith = withProgress.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(bodyWith).as("по умолчанию прогресс считается (обратная совместимость)")
                .contains("\"progress\":{");

        statistics().clear();
        MvcResult withoutProgress = mockMvc.perform(get("/api/v1/trips")
                        .param("withProgress", "false")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        long withoutProgressSql = statistics().getPrepareStatementCount();
        String bodyWithout = withoutProgress.getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(bodyWithout).contains("\"progress\":null");
        assertThat(bodyWithout).as("поле progress обязано остаться в контракте")
                .doesNotContain("\"progress\":{");
        System.out.println("TRIPS-QUERY-COUNT withProgress=" + withProgressSql
                + " withoutProgress=" + withoutProgressSql);
        assertThat(withoutProgressSql)
                .as("без прогресса запросов должно быть меньше (было %d, стало %d)",
                        withProgressSql, withoutProgressSql)
                .isLessThan(withProgressSql);
    }

    @Test
    @DisplayName("число SQL на GET /trips не растёт с числом походов")
    void queryCountDoesNotGrowWithTrips() throws Exception {
        createTrip("Trip 1");
        long one = queriesForList();

        for (int i = 2; i <= 5; i++) createTrip("Trip " + i);
        long five = queriesForList();

        System.out.println("TRIPS-QUERY-COUNT one=" + one + " five=" + five + " delta=" + (five - one));
        // +2 допуска на вариативность пакетных IN-запросов, но никак не +4×N.
        assertThat(five - one)
                .as("рост SQL между 1 и 5 походами (N+1 давал бы +16)")
                .isLessThanOrEqualTo(2);
        assertThat(five).isLessThanOrEqualTo(20);
    }
}

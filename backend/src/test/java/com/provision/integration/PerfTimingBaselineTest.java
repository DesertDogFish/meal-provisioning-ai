package com.provision.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k784 (аудит 2026-12, перф-остаток): p50/p95 на синтетике без профайлера.
 *
 * <p>Сценарии приёмки: **20** и **50** походов (3 дня каждый) для {@code GET /trips}
 * и **500** глобальных рецептов для {@code GET /recipes?page=0&size=50}. Меряем
 * end-to-end через MockMvc (фильтры + сериализация + БД), 3 прогрева и 15 замеров,
 * p50/p95 — методом ближайшего ранга. Числа печатаются в surefire-вывод и уходят
 * в отчёт; ассерты намеренно щедрые (p95 &lt; 1500 мс) — это локальная машина,
 * а не прод, и тайминг не должен флакать в CI.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k784: p50/p95 GET /trips и GET /recipes на синтетике")
class PerfTimingBaselineTest {

    private static final int RECIPES = 500;
    private static final int RUNS = 15;
    private static final int WARMUP = 3;

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_perf_timing"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;
    private Long userId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "perf-timing@test.com");
        userId = jdbc.queryForObject(
                "SELECT id FROM users WHERE email = 'perf-timing@test.com'", Long.class);
        seedRecipes();
        jdbc.execute("ANALYZE recipes");
        jdbc.execute("ANALYZE ingredient_prices");
    }

    private void seedRecipes() {
        jdbc.update("""
                INSERT INTO recipes (name, meal_type, base_servings, source, category, cook_minutes, trip_id)
                SELECT 'k784 timing recipe ' || g, 'DINNER', 4, 'MANUAL', 'КАШИ', 30, NULL
                FROM generate_series(1, ?) g
                """, RECIPES);
        jdbc.update("""
                INSERT INTO recipe_ingredients (recipe_id, ingredient_id, amount)
                SELECT r.id, i.id, 100
                FROM (SELECT id FROM recipes WHERE name LIKE 'k784 timing recipe %') r
                JOIN LATERAL (SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 3) i ON true
                """);
        jdbc.update("""
                INSERT INTO ingredient_prices (ingredient_id, price_per_unit, effective_from)
                SELECT i.id, 100 + (d % 10), DATE '2025-01-01' + d
                FROM (SELECT id FROM ingredients WHERE trip_id IS NULL) i
                CROSS JOIN generate_series(0, 99) d
                ON CONFLICT (ingredient_id, effective_from) DO NOTHING
                """);
    }

    private void seedTrips(int count, int alreadySeeded) {
        jdbc.update("""
                INSERT INTO trips (user_id, name, start_date, end_date, default_people)
                SELECT ?, 'perf trip ' || g, DATE '2026-06-01', DATE '2026-06-03', 2
                FROM generate_series(?, ?) g
                """, userId, alreadySeeded + 1, alreadySeeded + count);
        jdbc.update("""
                INSERT INTO trip_days (trip_id, day_date)
                SELECT t.id, DATE '2026-06-01' + d
                FROM trips t CROSS JOIN generate_series(0, 2) d
                WHERE t.user_id = ? AND t.name LIKE 'perf trip %'
                ON CONFLICT (trip_id, day_date) DO NOTHING
                """, userId);
    }

    /** p50/p95 в мс: 3 прогрева (не в счёт), затем RUNS замеров. */
    private Stats measure(String url) throws Exception {
        for (int i = 0; i < WARMUP; i++) {
            mockMvc.perform(get(url).header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk());
        }
        List<Double> times = new ArrayList<>();
        for (int i = 0; i < RUNS; i++) {
            long start = System.nanoTime();
            mockMvc.perform(get(url).header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk());
            times.add((System.nanoTime() - start) / 1_000_000.0);
        }
        Collections.sort(times);
        return new Stats(percentile(times, 50), percentile(times, 95));
    }

    private static double percentile(List<Double> sorted, int p) {
        int idx = (int) Math.ceil(p / 100.0 * sorted.size()) - 1;
        return sorted.get(Math.max(0, Math.min(idx, sorted.size() - 1)));
    }

    private record Stats(double p50, double p95) {
        @Override
        public String toString() {
            return String.format("p50=%.1fms p95=%.1fms", p50, p95);
        }
    }

    @Test
    @DisplayName("20 и 50 походов: p50/p95 GET /trips")
    void tripsTiming() throws Exception {
        seedTrips(20, 0);
        Stats twenty = measure("/api/v1/trips");
        seedTrips(30, 20);
        Stats fifty = measure("/api/v1/trips");

        System.out.println("PERF-TIMING trips20 " + twenty);
        System.out.println("PERF-TIMING trips50 " + fifty);

        assertThat(twenty.p95()).as("GET /trips, 20 походов").isLessThan(1500.0);
        assertThat(fifty.p95()).as("GET /trips, 50 походов").isLessThan(1500.0);
    }

    @Test
    @DisplayName("500 рецептов: p50/p95 GET /recipes?page=0&size=50")
    void recipesPageTiming() throws Exception {
        Stats page = measure("/api/v1/recipes?page=0&size=50");
        System.out.println("PERF-TIMING recipes500-page50 " + page);
        assertThat(page.p95()).as("GET /recipes?page=0&size=50, 500 рецептов").isLessThan(1500.0);
    }
}

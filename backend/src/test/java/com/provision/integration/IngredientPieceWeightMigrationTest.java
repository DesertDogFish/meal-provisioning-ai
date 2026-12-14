package com.provision.integration;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 2.
 *
 * V67 — бэкфилл piece_weight_g для PCS/PACK. Демо-каталог k1688 завёл три позиции
 * без веса; проверяем, что миграция закрывает их разумными значениями, не трогает
 * уже заполненный вес и KG/L, а повторный прогон безопасен.
 *
 * PW-M1: в чистой БД после всех миграций нет PCS/PACK без положительного веса.
 * PW-M2: V67 проставляет веса трём демо-позициям и страховочный дефолт прочим.
 * PW-M3: существующий вес и KG без веса не меняются; повторный прогон идемпотентен.
 */
@SpringBootTest
@ContainerSuite
@DisplayName("V67: бэкфилл веса штуки для PCS/PACK (product-nomenclature п.2)")
class IngredientPieceWeightMigrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_piece_weight_migration"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private JdbcTemplate jdbc;
    @Autowired private Flyway flyway;

    @BeforeEach
    void setUp() {
        TestDataIsolation.reset(jdbc, flyway);
    }

    private static String v67Sql() {
        try {
            Resource[] found = new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:db/migration/V67__*.sql");
            assertThat(found).as("миграция V67 в classpath").hasSize(1);
            return found[0].getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Не прочитать V67 из classpath", e);
        }
    }

    private long insertProduct(String name, String unit, String weight) {
        String weightSql = weight == null ? "NULL" : weight;
        return jdbc.queryForObject(
                "INSERT INTO ingredients (name, name_norm, unit, category_id, piece_weight_g) "
                        + "VALUES (?, lower(?), ?, (SELECT id FROM product_categories WHERE name = 'Прочее'), "
                        + weightSql + ") RETURNING id",
                Long.class, name, name, unit);
    }

    private BigDecimal weightOf(long id) {
        return jdbc.queryForObject("SELECT piece_weight_g FROM ingredients WHERE id = ?",
                BigDecimal.class, id);
    }

    private int violations() {
        Integer n = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE unit IN ('PCS','PACK') "
                        + "AND (piece_weight_g IS NULL OR piece_weight_g <= 0)", Integer.class);
        return n == null ? 0 : n;
    }

    @Test
    @DisplayName("PW-M1: после всех миграций в чистой БД нет PCS/PACK без веса")
    void noViolationsAfterMigrations() {
        assertThat(violations()).isZero();
    }

    @Test
    @DisplayName("PW-M2: V67 закрывает демо-позиции весами и прочие страховочным дефолтом")
    void backfillsDemoProductsAndFallback() {
        long bread = insertProduct("Батон нарезной", "PCS", null);
        long gas = insertProduct("Газ в баллоне", "PCS", null);
        long napkins = insertProduct("Салфетки", "PACK", null);
        long unknown = insertProduct("Неизвестная штука", "PCS", null);
        assertThat(violations()).as("нарушения воспроизведены").isEqualTo(4);

        jdbc.execute(v67Sql());

        assertThat(weightOf(bread)).isEqualByComparingTo("400");
        assertThat(weightOf(gas)).isEqualByComparingTo("350");
        assertThat(weightOf(napkins)).isEqualByComparingTo("100");
        assertThat(weightOf(unknown)).isEqualByComparingTo("100");
        assertThat(violations()).isZero();
    }

    @Test
    @DisplayName("PW-M3: существующий вес и KG без веса не меняются, повторный прогон безопасен")
    void preservesFilledWeightsAndMassUnits() {
        long egg = insertProduct("Яйцо куриное", "PCS", "55");
        long kg = insertProduct("Тестовая масса KG", "KG", null);

        jdbc.execute(v67Sql());
        jdbc.execute(v67Sql());

        assertThat(weightOf(egg)).isEqualByComparingTo("55");
        assertThat(weightOf(kg)).isNull();
        assertThat(violations()).isZero();
    }
}

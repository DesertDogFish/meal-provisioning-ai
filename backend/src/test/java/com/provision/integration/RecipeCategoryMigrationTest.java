package com.provision.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * k698: миграция V51 — категории блюд как сущность.
 *
 * <p>Проверяем состояние ПОСЛЕ миграции на чистой БД (TestDataIsolation.reset прогоняет
 * Flyway заново, включая сид-каталог): 7 категорий из сида, ни один рецепт не потерял
 * категорию, строковое зеркало совпадает со связью, уникальность по регистру держит БД,
 * а повторный прогон бэкфилла ничего не дублирует (rerun-safe).</p>
 */
@SpringBootTest
@ContainerSuite
@DisplayName("k698: миграция recipe_categories (V51)")
class RecipeCategoryMigrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_categories"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    @BeforeEach
    void setUp() {
        TestDataIsolation.reset(jdbc, flyway);
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    @Test
    @DisplayName("после миграции ровно 7 категорий, все уникальны без учёта регистра")
    void sevenCanonicalCategories() {
        assertThat(count("SELECT count(*) FROM recipe_categories")).isEqualTo(7);
        assertThat(count("SELECT count(DISTINCT lower(name)) FROM recipe_categories")).isEqualTo(7);
        assertThat(count("SELECT count(DISTINCT slug) FROM recipe_categories")).isEqualTo(7);

        List<String> names = jdbc.queryForList(
                "SELECT name FROM recipe_categories ORDER BY sort_order", String.class);
        assertThat(names).containsExactlyInAnyOrder(
                "КАШИ", "ВТОРОЕ", "ВЫПЕЧКА", "БУТЕРБРОДЫ", "СУПЫ", "ПЕРЕКУСЫ", "НАПИТКИ");
        // бэкфилл: slug = lower(name), sort_order — 1..7
        assertThat(count("SELECT count(*) FROM recipe_categories WHERE slug <> lower(name)"))
                .isZero();
        assertThat(jdbc.queryForList(
                "SELECT sort_order FROM recipe_categories ORDER BY sort_order", Integer.class))
                .containsExactly(1, 2, 3, 4, 5, 6, 7);
    }

    @Test
    @DisplayName("ни один рецепт с категорией не потерял связь; зеркало совпадает со справочником")
    void allRecipesLinkedAndMirrorConsistent() {
        long withCategory = count(
                "SELECT count(*) FROM recipes WHERE category IS NOT NULL AND btrim(category) <> ''");
        assertThat(withCategory).as("в сиде есть рецепты с категорией").isPositive();
        assertThat(count("SELECT count(*) FROM recipes WHERE category_id IS NULL "
                + "AND category IS NOT NULL AND btrim(category) <> ''"))
                .as("рецепты без category_id").isZero();
        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c "
                + "ON c.id = r.category_id "
                + "WHERE lower(btrim(r.category)) <> lower(c.name)"))
                .as("легаси-строка разошлась с сущностью").isZero();
    }

    @Test
    @DisplayName("уникальность по регистру держит БД: «выпечка» не вставляется второй раз")
    void caseInsensitiveUniqueness() {
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO recipe_categories (name, slug) VALUES ('выпечка', 'выпечка-дубль')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(count("SELECT count(*) FROM recipe_categories")).isEqualTo(7);
    }

    @Test
    @DisplayName("бэкфилл rerun-safe: повторный прогон не создаёт дублей и не рвёт связи")
    void backfillIsIdempotent() {
        List<Long> before = jdbc.queryForList(
                "SELECT id FROM recipes WHERE category_id IS NOT NULL ORDER BY id", Long.class);

        jdbc.execute("""
                WITH ranked AS (
                    SELECT upper(btrim(category)) AS key, btrim(category) AS spelling,
                           count(*) AS cnt, min(id) AS first_id
                    FROM recipes
                    WHERE category IS NOT NULL AND btrim(category) <> ''
                    GROUP BY upper(btrim(category)), btrim(category)
                ), canonical AS (
                    SELECT DISTINCT ON (key) key, spelling FROM ranked
                    ORDER BY key, cnt DESC, first_id
                )
                INSERT INTO recipe_categories (name, slug, sort_order)
                SELECT spelling, lower(spelling), 99 FROM canonical
                ON CONFLICT DO NOTHING
                """);
        jdbc.execute("""
                UPDATE recipes r SET category_id = c.id
                FROM recipe_categories c
                WHERE r.category_id IS NULL AND r.category IS NOT NULL
                  AND btrim(r.category) <> ''
                  AND lower(btrim(r.category)) = lower(c.name)
                """);

        assertThat(count("SELECT count(*) FROM recipe_categories")).isEqualTo(7);
        assertThat(jdbc.queryForList(
                "SELECT id FROM recipes WHERE category_id IS NOT NULL ORDER BY id", Long.class))
                .isEqualTo(before);
    }
}

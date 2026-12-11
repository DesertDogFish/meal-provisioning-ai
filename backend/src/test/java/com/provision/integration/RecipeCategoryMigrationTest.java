package com.provision.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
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
 *
 * <p>k1692: дубли по регистру, которые уже лежат в справочнике, склеивает V59 —
 * симулируем их той же схемой/данными и прогоняем V59 повторно (миграция rerun-safe).</p>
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

    /** Текст миграции V59 из classpath — тест гоняет ровно тот файл, что выкатывается. */
    private static String v59Sql() {
        try {
            Resource[] found = new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:db/migration/V59__*.sql");
            assertThat(found).as("миграция V59 в classpath").hasSize(1);
            return found[0].getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Не прочитать V59 из classpath", e);
        }
    }

    /**
     * Дубли по регистру и хвостовому пробелу — так их мог завести ручной ввод или старый
     * код помимо сервиса. Сводим рецепты к минимальному id, как это делал бэкфилл V51.
     */
    /**
     * Историческое состояние: дубли попадали в справочник ДО строгого индекса V51
     * ({@code uq_recipe_categories_name_lower}). Поэтому индекс снимаем — иначе БД
     * справедливо не пускает второй «Выпечка», и сценарий склейки не воспроизвести.
     * V59 нормированный ключ строит заново уже ПОСЛЕ склейки.
     */
    private void injectCaseDuplicates() {
        jdbc.execute("DROP INDEX IF EXISTS uq_recipe_categories_name_lower");
        // V59 уже применена в шаблоне теста — её нормированный ключ тоже мешает завести
        // дубль. Миграция построит его заново уже ПОСЛЕ склейки.
        jdbc.execute("DROP INDEX IF EXISTS uq_recipe_categories_name_norm");
        jdbc.update("INSERT INTO recipe_categories (name, slug, sort_order) VALUES "
                + "('Выпечка', 'vypechka-dup1', 42), ('выпечка ', 'vypechka-dup2', 43)");
        jdbc.update("UPDATE recipes r SET category_id = "
                + "(SELECT min(c.id) FROM recipe_categories c "
                + "  WHERE lower(btrim(c.name)) = lower(btrim(r.category))) "
                + "WHERE r.category IS NOT NULL AND btrim(r.category) <> ''");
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
    @DisplayName("k1692: хвостовой пробел — тот же ключ, дубль не вставляется")
    void trailingSpaceIsSameCategory() {
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO recipe_categories (name, slug) VALUES ('ВЫПЕЧКА ', 'выпечка-пробел')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(count("SELECT count(*) FROM recipe_categories")).isEqualTo(7);
    }

    @Test
    @DisplayName("k1692: V59 склеивает дубли по регистру, рецепты и зеркало уходят на канон")
    void duplicatesByCaseAreMerged() {
        injectCaseDuplicates();
        assertThat(count("SELECT count(*) FROM recipe_categories")).as("дубли заведены").isEqualTo(9);
        long recipesBefore = count("SELECT count(*) FROM recipes");
        long linkedBefore = count("SELECT count(*) FROM recipes WHERE category_id IS NOT NULL");

        jdbc.execute(v59Sql());

        assertThat(count("SELECT count(*) FROM recipe_categories")).as("осталось 7").isEqualTo(7);
        assertThat(count("SELECT count(DISTINCT lower(btrim(name))) FROM recipe_categories"))
                .isEqualTo(7);
        // Канон группы — самое частое написание (у дублей по одному голосу, у ВЫПЕЧКИ — большинство).
        assertThat(jdbc.queryForList(
                "SELECT name FROM recipe_categories WHERE lower(name) = 'выпечка'", String.class))
                .containsExactly("ВЫПЕЧКА");
        // Ни рецепт не потерян, ни связь не порвана; зеркало на каноне.
        assertThat(count("SELECT count(*) FROM recipes")).isEqualTo(recipesBefore);
        assertThat(count("SELECT count(*) FROM recipes WHERE category_id IS NOT NULL"))
                .isEqualTo(linkedBefore);
        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                + "WHERE r.category IS NOT NULL AND btrim(r.category) <> '' "
                + "AND lower(btrim(r.category)) <> lower(c.name)"))
                .as("зеркало разошлось с каноном").isZero();
        assertThat(count("SELECT count(*) FROM recipe_categories WHERE slug <> lower(btrim(name))"))
                .as("slug догнан").isZero();
    }

    @Test
    @DisplayName("k1692: повторный прогон V59 (rerun-safe) не меняет ни чисел, ни связей")
    void v59IsIdempotent() {
        injectCaseDuplicates();
        String sql = v59Sql();
        jdbc.execute(sql);
        List<Long> categoriesAfterFirst = jdbc.queryForList(
                "SELECT id FROM recipe_categories ORDER BY id", Long.class);
        List<Long> linksAfterFirst = jdbc.queryForList(
                "SELECT category_id FROM recipes ORDER BY id", Long.class);

        jdbc.execute(sql);

        assertThat(jdbc.queryForList("SELECT id FROM recipe_categories ORDER BY id", Long.class))
                .isEqualTo(categoriesAfterFirst);
        assertThat(jdbc.queryForList("SELECT category_id FROM recipes ORDER BY id", Long.class))
                .isEqualTo(linksAfterFirst);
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
        jdbc.update("""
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

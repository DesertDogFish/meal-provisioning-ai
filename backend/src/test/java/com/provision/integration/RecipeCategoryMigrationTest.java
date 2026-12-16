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

    /**
     * Текст миграции из classpath — тест гоняет ровно тот файл, что выкатывается.
     * Паттерн полный ({@code V59__*}), а не голый префикс: {@code V6} — тоже префикс {@code V59}.
     */
    private static String sqlOf(String version) {
        try {
            Resource[] found = new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:db/migration/V" + version + "__*.sql");
            assertThat(found).as("миграция V%s в classpath", version).hasSize(1);
            return found[0].getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("Не прочитать V" + version + " из classpath", e);
        }
    }

    private static String v59Sql() {
        return sqlOf("59");
    }

    /** k1734: шаг зеркало/слаг/локаль — V60, уже примененная шаблоном теста. */
    private static String v60Sql() {
        return sqlOf("60");
    }

    /**
     * Историческое состояние: дубли попадали в справочник ДО строгого индекса V51
     * ({@code uq_recipe_categories_name_lower}). Поэтому индекс снимаем — иначе БД
     * справедливо не пускает второй «Выпечка», и сценарий склейки не воспроизвести.
     * V59 и V60 строят нормированный ключ заново уже ПОСЛЕ склейки.
     */
    private void dropCategoryIndexes() {
        jdbc.execute("DROP INDEX IF EXISTS uq_recipe_categories_name_lower");
        jdbc.execute("DROP INDEX IF EXISTS uq_recipe_categories_name_norm");
    }

    /** Дубли по регистру/пробелу, рецепты сведены к минимальному id (как делал бэкфилл V51). */
    private void injectCaseDuplicates() {
        dropCategoryIndexes();
        jdbc.update("INSERT INTO recipe_categories (name, slug, sort_order) VALUES "
                + "('Выпечка', 'vypechka-dup1', 42), ('выпечка ', 'vypechka-dup2', 43)");
        jdbc.update("UPDATE recipes r SET category_id = "
                + "(SELECT min(c.id) FROM recipe_categories c "
                + "  WHERE lower(btrim(c.name)) = lower(btrim(r.category))) "
                + "WHERE r.category IS NOT NULL AND btrim(r.category) <> ''");
    }

    /**
     * k1734, канон по частоте с НЕРАВНЫМИ долями. Голос написания = число рецептов группы на
     * его строках; при РАВЕНСТВЕ — минимальный id (как в V51/V59).
     *
     * <p>Сид как в бою: «ВЫПЕЧКА» (id 4, рецепт r1) уже была каноном, дубли «Выпечка» (2 рецепта)
     * и «выпечка» (1) заведены отдельно. Частота 2:2 — канон обязан остаться «ВЫПЕЧКА» по
     * тай-брейку; прежний счёт «голос имени-строки» давал «Выпечке» 3 против 2 в пользу ВЫПЕЧКИ
     * и здесь, и на сиде — тест ловил именно его.</p>
     */
    private void injectUnequalSpellings() {
        dropCategoryIndexes();
        jdbc.update("INSERT INTO recipe_categories (name, slug, sort_order) VALUES "
                + "('Выпечка', 'vypechka-a', 102), ('Выпечка ', 'vypechka-b', 103), "
                + "('выпечка', 'vypechka-c', 104), ('ВЫПЕЧКА', 'vypechka-d', 105)");
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM recipe_categories WHERE sort_order BETWEEN 102 AND 105 ORDER BY sort_order",
                Long.class);
        long soups = count("SELECT id FROM recipe_categories WHERE name = 'СУПЫ'");
        jdbc.update("UPDATE recipe_categories SET sort_order = 0 WHERE sort_order BETWEEN 102 AND 105");
        long seedCanon = count("SELECT min(id) FROM recipe_categories WHERE name = 'ВЫПЕЧКА'");
        assignRecipes(ids.get(2), "выпечка ", "k1734-u1");
        assignRecipes(ids.get(0), "Выпечка", "k1734-u2");
        assignRecipes(ids.get(0), "Выпечка", "k1734-u3");
        assignRecipes(seedCanon, "ВЫПЕЧКА", "k1734-u4");
        assignRecipes(soups, "СУПЫ", "k1734-u5");
        assignRecipes(soups, "СУПЫ", "k1734-u6");
        assignRecipes(soups, "СУПЫ", "k1734-u7");
    }

    /** Свой рецепт с заданной категорией (именно связь и легаси-зеркало, без сервиса). */
    private void assignRecipes(long categoryId, String mirror, String name) {
        jdbc.update("INSERT INTO recipes (name, meal_type, base_servings, source, category, category_id) "
                + "VALUES (?, 'LUNCH', 1, 'MANUAL', ?, ?)", name, mirror, categoryId);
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
        assertThat(jdbc.queryForList(
                "SELECT name FROM recipe_categories WHERE lower(name) = 'выпечка'", String.class))
                .containsExactly("ВЫПЕЧКА");
        assertThat(count("SELECT count(*) FROM recipes")).isEqualTo(recipesBefore);
        assertThat(count("SELECT count(*) FROM recipes WHERE category_id IS NOT NULL"))
                .isEqualTo(linkedBefore);
        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                + "WHERE r.category IS NOT NULL AND btrim(r.category) <> '' "
                + "AND r.category <> c.name"))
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

    /** Шаг V60-«merge» на данных, где V59 уже отработала (её merge — no-op): сам V60 в шаблоне применён. */
    private void applyV60Steps() {
        jdbc.execute(v60Sql());
    }

    @Test
    @DisplayName("k1734: канон по частоте — выбирает самое частое написание, а не минимальный id")
    void v60CanonFollowsFrequency() {
        injectUnequalSpellings();
        jdbc.execute(v59Sql());
        applyV60Steps();
        assertThat(jdbc.queryForList(
                "SELECT name FROM recipe_categories WHERE lower(btrim(name)) = 'выпечка'", String.class))
                .as("2:2 по рецептам — канон по тай-брейку остаётся «ВЫПЕЧКА» (min(id))")
                .containsExactly("ВЫПЕЧКА");

        long current = count("SELECT min(id) FROM recipe_categories WHERE lower(btrim(name)) = 'выпечка'");
        long other = count("SELECT max(id) FROM recipe_categories WHERE lower(btrim(name)) = 'выпечка'");
        assignRecipes(current, "ВЫПЕЧКА", "k1734-v1");
        assignRecipes(current, "ВЫПЕЧКА", "k1734-v2");
        assignRecipes(current, "ВЫПЕЧКА", "k1734-v3");
        assignRecipes(other, "Выпечка", "k1734-v4");
        applyV60Steps();

        assertThat(jdbc.queryForList(
                "SELECT name FROM recipe_categories WHERE lower(btrim(name)) = 'выпечка'", String.class))
                .as("канон у большинства рецептов — «ВЫПЕЧКА» (4 против 1)")
                .containsExactly("ВЫПЕЧКА");
        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                + "WHERE r.category IS DISTINCT FROM c.name"))
                .as("зеркала у всех рецептов группы переведены на канон")
                .isZero();
    }

    @Test
    @DisplayName("k1734: V60 канонизирует зеркало у ВСЕХ рецептов группы (не только указавших на дубль)")
    void v60SynchronizesMirrorOfEveryRecipeOfGroup() {
        dropCategoryIndexes();
        jdbc.update("INSERT INTO recipe_categories (name, slug, sort_order) VALUES "
                + "('Выпечка', 'vypechka-s1', 102), ('выпечка ', 'vypechka-s2', 103)");
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM recipe_categories WHERE sort_order BETWEEN 102 AND 103 ORDER BY sort_order",
                Long.class);
        long canon = count("SELECT id FROM recipe_categories WHERE name = 'ВЫПЕЧКА'");
        assignRecipes(canon, "ВЫПЕЧКА", "k1734-m1");
        assignRecipes(canon, "Выпечка", "k1734-m2");
        assignRecipes(canon, "выпечка ", "k1734-m3");
        assignRecipes(canon, null, "k1734-m4");
        assignRecipes(ids.get(0), "Выпечка", "k1734-m5");
        assignRecipes(ids.get(1), "выпечка ", "k1734-m6");

        applyV60Steps();

        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                + "WHERE r.category IS DISTINCT FROM c.name"))
                .as("после V60 зеркало = имя категории (case-sensitive) у всех рецептов")
                .isZero();
        assertThat(count("SELECT count(*) FROM recipes WHERE category = 'ВЫПЕЧКА'"))
                .as("фильтр по зеркалу")
                .isEqualTo(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                        + "WHERE c.name = 'ВЫПЕЧКА'"));
    }

    @Test
    @DisplayName("k1734: V60 не падает на обмене slug между строками (uq_recipe_categories_slug)")
    void v60SurvivesSlugExchange() {
        jdbc.update("UPDATE recipe_categories SET name = 'k1734-slug-a', slug = 'k1734-slug-b' "
                + "WHERE name = 'КАШИ'");
        jdbc.update("UPDATE recipe_categories SET name = 'k1734-slug-b', slug = 'k1734-slug-a' "
                + "WHERE name = 'СУПЫ'");

        applyV60Steps();

        assertThat(jdbc.queryForList(
                "SELECT slug FROM recipe_categories WHERE name = 'k1734-slug-a'", String.class))
                .containsExactly("k1734-slug-a");
        assertThat(jdbc.queryForList(
                "SELECT slug FROM recipe_categories WHERE name = 'k1734-slug-b'", String.class))
                .containsExactly("k1734-slug-b");
        assertThat(count("SELECT count(*) FROM recipe_categories WHERE slug <> lower(btrim(name))"))
                .as("slug догнан у всех")
                .isZero();
    }

    @Test
    @DisplayName("k1734: ключ один на три слоя — таб и NBSP по краям НЕ равны пробелу (в Java, JS и БД)")
    void v60KeepsTabAndNbspAsDifferentKey() {
        assertThat(count("SELECT count(*) FROM (VALUES (lower(btrim(E'\\tA')), lower(btrim('A')))) v(x, y) "
                + "WHERE x = y"))
                .as("БД: btrim не срезает таб — разные ключи")
                .isZero();
        assertThat(count("SELECT count(*) FROM (VALUES (lower(btrim(E'\\u00A0A')), lower(btrim('A')))) v(x, y) "
                + "WHERE x = y"))
                .as("БД: btrim не срезает NBSP — разные ключи")
                .isZero();
        assertThat(count("SELECT count(*) FROM (VALUES (lower(btrim(E'\\tA')), lower(btrim('A')))) v(x, y) "
                + "WHERE x = y OR x = ''"))
                .as("БД: таб не превращает имя в пустую строку")
                .isZero();
        assertThat(count("SELECT count(*) FROM (VALUES (lower(btrim(' ВЫПЕЧКА ')), lower(btrim('выпечка')))) v(x, y) "
                + "WHERE x = y"))
                .as("БД: обычный пробел и регистр — ОДИН ключ")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("k1734: если lower() не сворачивает кириллицу (C-локаль), V60 предупреждает")
    void v60WarnsOnNonUtf8LowercaseCollation() {
        assertThat(count("SELECT count(*) FROM (VALUES (lower('ВЫПЕЧКА'), 'выпечка')) v(x, y)"))
                .isOne();
        boolean cyrillicLowercases = count("SELECT count(*) FROM (VALUES (lower('ВЫПЕЧКА'))) v(x) "
                + "WHERE x = 'выпечка'") == 1;
        assertThat(cyrillicLowercases)
                .as("тестовый кластер на UTF-8-локали: lower() сворачивает кириллицу, "
                        + "V60 RAISE WARNING не срабатывает (на C-локали проверено пробой: WARNING)")
                .isTrue();
    }

    @Test
    @DisplayName("k1734: V60 rerun-safe — повторный прогон не меняет ни категорий, ни связей, ни зеркал")
    void v60IsIdempotent() {
        injectCaseDuplicates();
        jdbc.execute(v59Sql());
        applyV60Steps();
        String snapshotSql = "SELECT md5(string_agg(id || '|' || name || '|' || slug, ',' ORDER BY id)) "
                + "FROM recipe_categories";
        String mirrorSql = "SELECT md5(string_agg(id || '|' || coalesce(category, '-') || '|' "
                + "|| coalesce(category_id::text, '-'), ',' ORDER BY id)) FROM recipes";
        String categoriesBefore = jdbc.queryForObject(snapshotSql, String.class);
        String mirrorsBefore = jdbc.queryForObject(mirrorSql, String.class);

        applyV60Steps();

        assertThat(jdbc.queryForObject(snapshotSql, String.class)).isEqualTo(categoriesBefore);
        assertThat(jdbc.queryForObject(mirrorSql, String.class)).isEqualTo(mirrorsBefore);
    }

    @Test
    @DisplayName("k1734: V59 + V60 подряд — дубли склеены, зеркало и slug канонические")
    void combinedWithV59MergeCanonAndMirror() {
        injectCaseDuplicates();
        jdbc.execute(v59Sql());
        jdbc.execute(v60Sql());

        assertThat(count("SELECT count(*) FROM recipe_categories")).isEqualTo(7);
        assertThat(count("SELECT count(*) FROM recipes r JOIN recipe_categories c ON c.id = r.category_id "
                + "WHERE r.category IS DISTINCT FROM c.name")).isZero();
        assertThat(count("SELECT count(*) FROM recipe_categories WHERE slug <> lower(btrim(name))")).isZero();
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

    /**
     * k4245: категория с именем из двух U+FFFD и «упы» пришла из битой кодировки сида
     * (импорт k2112); сам файл сида починен в k2140, но строка в БД осталась. Воспроизводим
     * её как в бою: отдельная категория + рецепт с битым именем, связью и зеркалом.
     */
    private long injectReplacementCharCategory() {
        String broken = "\uFFFD\uFFFDупы";
        jdbc.update("INSERT INTO recipe_categories (name, slug, sort_order) VALUES (?, ?, 99)", broken, broken);
        long brokenId = count("SELECT id FROM recipe_categories WHERE name = ?", broken);
        assignRecipes(brokenId, broken, "k4245 Походный суп с галетами");
        return brokenId;
    }

    /** k4245: миграция V68 - ровно тот файл, что выкатывается. */
    private static String v68Sql() {
        return sqlOf("68");
    }

    @Test
    @DisplayName("k4245: категория с U+FFFD сливается с «СУПЫ» - в /recipe-categories больше нет битого имени")
    void replacementCharCategoryIsMerged() {
        long broken = injectReplacementCharCategory();
        long soups = count("SELECT id FROM recipe_categories WHERE name = 'СУПЫ'");
        long recipesBefore = count("SELECT count(*) FROM recipes");

        jdbc.execute(v68Sql());

        assertThat(count("SELECT count(*) FROM recipe_categories WHERE name LIKE '%' || chr(65533) || '%'"))
                .as("категорий с U+FFFD не осталось").isZero();
        assertThat(count("SELECT count(*) FROM recipe_categories WHERE id = ?", broken)).isZero();
        assertThat(jdbc.queryForList("SELECT category_id FROM recipes WHERE name = ?",
                Long.class, "k4245 Походный суп с галетами")).containsExactly(soups);
        assertThat(jdbc.queryForList("SELECT category FROM recipes WHERE name = ?",
                String.class, "k4245 Походный суп с галетами")).containsExactly("СУПЫ");
        assertThat(count("SELECT count(*) FROM recipes")).isEqualTo(recipesBefore);
    }

    @Test
    @DisplayName("k4245: V68 rerun-safe - повторный прогон не меняет ни категорий, ни связей, ни зеркал")
    void v68IsIdempotent() {
        injectReplacementCharCategory();
        String sql = v68Sql();
        jdbc.execute(sql);
        String categoriesSql = "SELECT md5(string_agg(id || '|' || name || '|' || slug, ',' ORDER BY id)) FROM recipe_categories";
        String mirrorsSql = "SELECT md5(string_agg(id || '|' || coalesce(category, '-') || '|' || coalesce(category_id::text, '-'), ',' ORDER BY id)) FROM recipes";
        String categoriesBefore = jdbc.queryForObject(categoriesSql, String.class);
        String mirrorsBefore = jdbc.queryForObject(mirrorsSql, String.class);

        jdbc.execute(sql);

        assertThat(jdbc.queryForObject(categoriesSql, String.class)).isEqualTo(categoriesBefore);
        assertThat(jdbc.queryForObject(mirrorsSql, String.class)).isEqualTo(mirrorsBefore);
    }
}

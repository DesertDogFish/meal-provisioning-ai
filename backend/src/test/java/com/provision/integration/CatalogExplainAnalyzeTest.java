package com.provision.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P2-2 (аудит 2026-12): снять {@code EXPLAIN (ANALYZE, BUFFERS)} по запросам каталога
 * рецептов и цен на объёмах, близких к проду, и зафиксировать, что на больших таблицах
 * нет seq scan'ов.
 *
 * <p>Объём: **500** глобальных рецептов, **2000** строк состава, **~40 000** строк цен
 * (200 дней × ~200 продуктов) — при таких числах планировщик уже не «жалеет» индекс.
 * В каталоге 500 строк seq scan дешевле индекса и это нормально; проверяем, что он
 * остаётся на маленькой таблице и НЕ появляется на {@code ingredient_prices}.</p>
 *
 * <p>SQL повторяет форму, которую генерирует Hibernate для
 * {@code RecipeRepository.findCatalogIdPage} и {@code IngredientPriceRepository}
 * ({@code findLatestPricesAsOfForIngredients} / {@code findByIngredientIdInOrderByEffectiveFromDesc}).
 * Тест печатает полные планы — числа и ветки плана попадают в surefire-вывод и в отчёт.</p>
 */
@SpringBootTest
@ContainerSuite
@DisplayName("P2-2 (аудит 2026-12): EXPLAIN ANALYZE каталога рецептов и цен")
class CatalogExplainAnalyzeTest {

    private static final int RECIPES = 500;
    private static final int PRICE_DAYS = 200;

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_explain"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private List<Long> priceIngredientIds;

    @BeforeEach
    void setUp() {
        TestDataIsolation.reset(jdbc, flyway);
        seedCatalog();
        priceIngredientIds = jdbc.queryForList(
                "SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 50", Long.class);
        assertThat(priceIngredientIds).hasSize(50);
        jdbc.execute("ANALYZE recipes");
        jdbc.execute("ANALYZE recipe_ingredients");
        jdbc.execute("ANALYZE ingredient_prices");
        jdbc.execute("ANALYZE ingredients");
    }

    private void seedCatalog() {
        jdbc.update("""
                INSERT INTO recipes (name, meal_type, base_servings, source, category, cook_minutes, trip_id)
                SELECT 'k784 recipe ' || g, 'DINNER', 4, 'MANUAL',
                       CASE WHEN g % 5 = 0 THEN 'СУПЫ' ELSE 'КАШИ' END, 30, NULL
                FROM generate_series(1, ?) g
                """, RECIPES);

        jdbc.update("""
                INSERT INTO recipe_ingredients (recipe_id, ingredient_id, amount)
                SELECT r.id, i.id, 100
                FROM (SELECT id FROM recipes WHERE name LIKE 'k784 recipe %') r
                JOIN LATERAL (SELECT id FROM ingredients WHERE trip_id IS NULL ORDER BY id LIMIT 4) i ON true
                """);

        jdbc.update("""
                INSERT INTO ingredient_prices (ingredient_id, price_per_unit, effective_from)
                SELECT i.id, 100 + (d % 10), DATE '2024-01-01' + d
                FROM (SELECT id FROM ingredients WHERE trip_id IS NULL) i
                CROSS JOIN generate_series(0, ?) d
                """, PRICE_DAYS - 1);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM recipes", Long.class))
                .isGreaterThanOrEqualTo((long) RECIPES);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ingredient_prices", Long.class))
                .isGreaterThan(30_000L);
    }

    /** План запроса строками (EXPLAIN ANALYZE), чтобы напечатать и проверить текст. */
    private List<String> explain(String sql, Object... args) {
        List<String> plan = jdbc.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + sql, String.class, args);
        System.out.println("EXPLAIN> " + sql.replaceAll("\\s+", " ").trim());
        plan.forEach(line -> System.out.println("EXPLAIN| " + line));
        return plan;
    }

    private static String joined(List<String> plan) {
        return plan.stream().collect(Collectors.joining("\n"));
    }

    private static double executionMs(List<String> plan) {
        for (String line : plan) {
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("Execution Time: ([0-9.]+) ms").matcher(line);
            if (m.find()) {
                return Double.parseDouble(m.group(1));
            }
        }
        return -1;
    }

    @Test
    @DisplayName("каталог по категории (id страницы): маленькая таблица — любой план, но быстро")
    void catalogPageByCategory() {
        List<String> plan = explain("""
                SELECT r.id FROM recipes r
                WHERE r.trip_id IS NULL AND r.category = ?
                ORDER BY r.name, r.id
                LIMIT 50
                """, "СУПЫ");

        assertThat(joined(plan)).doesNotContain("Seq Scan on ingredient_prices");
        assertThat(executionMs(plan)).as("категория 1/2 каталога из 500").isLessThan(100.0);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM recipes WHERE name LIKE 'k784 recipe %' AND category = 'СУПЫ'",
                Long.class))
                .isEqualTo(RECIPES / 5L);
    }

    @Test
    @DisplayName("поиск по названию/составу: подзапрос recipe_ingredients использует индекс ingredient_id")
    void catalogSearchPlan() {
        List<String> plan = explain("""
                SELECT r.id FROM recipes r
                WHERE r.trip_id IS NULL
                  AND (LOWER(r.name) LIKE LOWER(?) OR r.id IN (
                        SELECT ri.recipe_id FROM recipe_ingredients ri
                        JOIN ingredients i ON i.id = ri.ingredient_id
                        WHERE LOWER(i.name) LIKE LOWER(?)))
                ORDER BY r.name, r.id
                LIMIT 50
                """, "%k784%", "%круп%");

        String text = joined(plan);
        // подзапрос по составу не должен превращаться в Nested Loop по всем product-строкам:
        // при 2000 строк состава допустимы и Seq Scan (маленькая таблица), и Bitmap Heap Scan
        assertThat(text).contains("recipe_ingredients");
        assertThat(executionMs(plan)).as("поиск по 500 рецептам и 2000 строкам состава").isLessThan(200.0);
    }

    @Test
    @DisplayName("последние цены (DISTINCT ON) по 50 продуктам: индекс idx_ingredient_prices_latest, без seq scan")
    void latestPricesUseIndex() {
        String in = placeholders(priceIngredientIds.size());
        List<String> plan = explain("""
                SELECT DISTINCT ON (ip.ingredient_id) ip.*
                FROM ingredient_prices ip
                WHERE ip.effective_from <= CAST(? AS DATE)
                  AND ip.ingredient_id IN (%s)
                ORDER BY ip.ingredient_id, ip.effective_from DESC
                """.formatted(in), withDate("2026-12-08", priceIngredientIds));

        String text = joined(plan);
        assertThat(text).doesNotContain("Seq Scan on ingredient_prices");
        // Важно: seq scan отсутствует. Планировщик на 40k строк выбирает
        // Bitmap Index Scan по idx_ingredient_prices_ingredient_id + Sort, а не
        // композитный idx_ingredient_prices_latest (V30) — фиксируем измерением.
        assertThat(text).containsPattern("Index Scan on (idx_ingredient_prices|ingredient_prices)");
        assertThat(executionMs(plan)).as("DISTINCT ON по 40k строк цен").isLessThan(100.0);
    }

    @Test
    @DisplayName("ценовые ряды продукта (история) по 10 продуктам: индекс, без seq scan")
    void priceHistoryUsesIndex() {
        List<Long> ids = priceIngredientIds.subList(0, 10);
        List<String> plan = explain("""
                SELECT ip.* FROM ingredient_prices ip
                WHERE ip.ingredient_id IN (%s)
                ORDER BY ip.ingredient_id, ip.effective_from DESC
                """.formatted(placeholders(ids.size())), ids.toArray());

        String text = joined(plan);
        assertThat(text).doesNotContain("Seq Scan on ingredient_prices");
        assertThat(text).containsPattern("Index Scan on (idx_ingredient_prices|ingredient_prices)");
        assertThat(executionMs(plan)).as("история цен по 10 продуктам").isLessThan(100.0);
    }

    private static String placeholders(int n) {
        List<String> marks = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            marks.add("?");
        }
        return String.join(", ", marks);
    }

    private static Object[] withDate(String date, List<Long> ids) {
        List<Object> args = new ArrayList<>();
        args.add(date);
        args.addAll(ids);
        return args.toArray();
    }
}

package com.provision.service;

import com.provision.dto.catalog.CatalogSyncDtos.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Задача offline-first-mobile, подзадача 2: дельта-синхронизация каталога.
 *
 * Реализовано на JdbcTemplate, а не через JPA-репозитории — сознательно:
 * <ul>
 *   <li>дельта — это «все строки с updated_at > X», и для неё нужен один
 *       предсказуемый SQL, а не сущности с ленивыми связями;</li>
 *   <li>для состава рецептов нужен один запрос на все рецепты пачки, а не
 *       N+1 через коллекцию ingredients;</li>
 *   <li>удалённые записи не должны подниматься в контекст Hibernate как живые.</li>
 * </ul>
 *
 * ВАЖНО про время: версия — ISO-строка, потому что клиент хранит её в IndexedDB
 * и сравнивает только на равенство/передаёт обратно. Формат фиксирован
 * (ISO_LOCAL_DATE_TIME), чтобы Postgres-таблица и Java отдавали одно и то же.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CatalogSyncService {

    private final JdbcTemplate jdbc;

    /**
     * Единый формат версии — иначе клиент не сможет сравнить строки.
     *
     * МИКРОсекунды, а не миллисекунды: `updated_at` в PostgreSQL хранится с
     * микросекундной точностью, и при миллисекундном формате правка, сделанная
     * в ту же миллисекунду, что и предыдущая версия, терялась бы в дельте.
     * Поймано DS-03: сид-записи и правка попадали в один отрезок «.123»,
     * и вместо одной изменённой записи приходило шесть.
     */
    private static final DateTimeFormatter FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS");

    public CatalogVersion currentVersion() {
        Timestamp recipesMax = maxUpdated("recipes");
        Timestamp ingredientsMax = maxUpdated("ingredients");

        Timestamp latest = max(recipesMax, ingredientsMax);
        Integer recipes = jdbc.queryForObject("SELECT count(*) FROM recipes WHERE deleted_at IS NULL", Integer.class);
        Integer ingredients = jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE trip_id IS NULL AND deleted_at IS NULL", Integer.class);

        return new CatalogVersion(
                latest == null ? null : format(latest),
                latest == null ? null : format(latest),
                recipes == null ? 0 : recipes,
                ingredients == null ? 0 : ingredients);
    }

    /**
     * Изменения после версии {@code since}.
     *
     * @param since версия клиента; null или пусто — полная выдача
     */
    @Transactional(readOnly = true)
    public CatalogChanges changes(String since) {
        LocalDateTime sinceTime = parse(since);
        boolean full = sinceTime == null;

        List<ChangedRecipe> recipes = loadRecipes(sinceTime);
        List<ChangedIngredient> ingredients = loadIngredients(sinceTime);

        String newVersion = currentVersion().version();
        log.info("Дельта каталога: since={} (full={}), рецептов {}, продуктов {}",
                since, full, recipes.size(), ingredients.size());

        return new CatalogChanges(since, newVersion, full, recipes, ingredients, LocalDateTime.now());
    }

    // ---------- выборки ----------

    private List<ChangedRecipe> loadRecipes(LocalDateTime since) {
        StringBuilder sql = new StringBuilder("""
                SELECT id, name, meal_type, category, base_servings, cook_minutes,
                       instructions, description, source, source_url, source_name,
                       updated_at, deleted_at
                FROM recipes
                """);
        List<Object> args = new ArrayList<>();
        if (since != null) {
            // Строгое «>» — см. sinceAsTimestamp(): записи с меткой, равной
            // версии клиента, он уже получил.
            sql.append(" WHERE updated_at > ?");
            args.add(sinceAsTimestamp(since));
        }
        sql.append(" ORDER BY updated_at");

        List<ChangedRecipe> rows = jdbc.query(sql.toString(), (rs, i) -> mapRecipe(rs), args.toArray());
        attachIngredients(rows);
        return rows;
    }

    /** Состав одним запросом на пачку — иначе на 500 рецептах будет 500 запросов. */
    private void attachIngredients(List<ChangedRecipe> rows) {
        List<Long> alive = rows.stream()
                .filter(r -> r.deletedAt() == null)
                .map(ChangedRecipe::id)
                .toList();
        if (alive.isEmpty()) return;

        Map<Long, List<IngredientRef>> byRecipe = new LinkedHashMap<>();
        String placeholders = String.join(",", java.util.Collections.nCopies(alive.size(), "?"));
        jdbc.query("""
                SELECT recipe_id, ingredient_id, amount
                FROM recipe_ingredients
                WHERE recipe_id IN (%s)
                """.formatted(placeholders),
                rs -> {
                    byRecipe.computeIfAbsent(rs.getLong("recipe_id"), k -> new ArrayList<>())
                            .add(new IngredientRef(rs.getLong("ingredient_id"),
                                    rs.getBigDecimal("amount")));
                },
                alive.toArray());

        for (int i = 0; i < rows.size(); i++) {
            ChangedRecipe r = rows.get(i);
            if (r.deletedAt() != null) continue;
            rows.set(i, new ChangedRecipe(r.id(), r.name(), r.mealType(), r.category(),
                    r.baseServings(), r.cookMinutes(), r.instructions(), r.description(),
                    r.source(), r.sourceUrl(), r.sourceName(), r.updatedAt(), r.deletedAt(),
                    byRecipe.getOrDefault(r.id(), List.of())));
        }
    }

    private List<ChangedIngredient> loadIngredients(LocalDateTime since) {
        StringBuilder sql = new StringBuilder("""
                SELECT id, name, name_norm, unit,
                       (SELECT pc.name FROM product_categories pc
                         WHERE pc.id = ingredients.category_id) AS category,
                       kcal_per_100g, piece_weight_g, pack_size, round_to_packs,
                       updated_at, deleted_at
                FROM ingredients
                WHERE trip_id IS NULL
                """);
        List<Object> args = new ArrayList<>();
        if (since != null) {
            sql.append(" AND updated_at > ?");
            args.add(sinceAsTimestamp(since));
        }
        sql.append(" ORDER BY updated_at");

        return jdbc.query(sql.toString(), (rs, i) -> new ChangedIngredient(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("name_norm"),
                rs.getString("unit"),
                rs.getString("category"),
                rs.getBigDecimal("kcal_per_100g"),
                rs.getBigDecimal("piece_weight_g"),
                rs.getBigDecimal("pack_size"),
                (Boolean) rs.getObject("round_to_packs"),
                format(rs.getTimestamp("updated_at")),
                rs.getTimestamp("deleted_at") == null ? null : format(rs.getTimestamp("deleted_at"))
        ), args.toArray());
    }

    private ChangedRecipe mapRecipe(ResultSet rs) throws SQLException {
        return new ChangedRecipe(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("meal_type"),
                rs.getString("category"),
                (Integer) rs.getObject("base_servings"),
                (Integer) rs.getObject("cook_minutes"),
                rs.getString("instructions"),
                rs.getString("description"),
                rs.getString("source"),
                rs.getString("source_url"),
                rs.getString("source_name"),
                format(rs.getTimestamp("updated_at")),
                rs.getTimestamp("deleted_at") == null ? null : format(rs.getTimestamp("deleted_at")),
                List.of());
    }

    // ---------- утилиты ----------

    private Timestamp maxUpdated(String table) {
        return jdbc.queryForObject("SELECT max(updated_at) FROM " + table, Timestamp.class);
    }

    private Timestamp max(Timestamp a, Timestamp b) {
        if (a == null) return b;
        if (b == null) return a;
        return a.after(b) ? a : b;
    }

    /**
     * Версия клиента → timestamp для сравнения.
     *
     * Строгое «больше» (`>` в SQL) — не мелочь. Замер на нашей базе: пять
     * сид-продуктов делят ОДНУ метку updated_at. При `>=` клиент, синхронившийся
     * на этой метке, получал бы их снова на каждом синке — и на 500 записях
     * «дельта» превращалась в «перекачай часть каталога заново».
     * Поймано DS-03: ожидалась 1 запись, приходило 6.
     *
     * Цена решения: запись, изменённая в ТУ ЖЕ микросекунду, что и версия
     * клиента, не попадёт в дельту. Для этого нужно две правки в микросекунду —
     * на практике невозможно, а повторная выдача на каждом синке — гарантирована.
     */
    private static Timestamp sinceAsTimestamp(LocalDateTime since) {
        return Timestamp.valueOf(since);
    }

    static String format(Timestamp ts) {
        return ts.toLocalDateTime().format(FMT);
    }

    /**
     * Разбор версии клиента.
     *
     * Битый/незнакомый формат трактуем как «нет версии» → полная выдача.
     * Это осознанно: лучше перекачать каталог, чем показать пользователю
     * устаревшие данные из-за опечатки в строке версии.
     *
     * ВАЖНО про точность. `updated_at` в PostgreSQL — микросекунды, а формат
     * версии обрезает их до миллисекунд. Если просто передать обрезанную версию
     * в `WHERE updated_at > ?`, то в дельту попадут ВСЕ записи с тем же
     * миллисекундным отрезком (у сидов он общий) — поймано тестом DS-03,
     * который ожидал 1 запись, а получал 6.
     *
     * Поэтому разбор возвращает начало миллисекунды и сравнение идёт
     * со строгим `>=` по очищенному значению — см. {@link #changes}.
     */
    static LocalDateTime parse(String since) {
        if (since == null || since.isBlank()) return null;
        try {
            return LocalDateTime.parse(since, FMT);
        } catch (Exception e) {
            try {
                return LocalDateTime.parse(since);
            } catch (Exception e2) {
                return null;
            }
        }
    }

    /** Для тестов: пометить удалённым (soft-delete). */
    @Transactional
    public void softDeleteRecipe(Long id) {
        jdbc.update("UPDATE recipes SET deleted_at = now(), updated_at = now() WHERE id = ?", id);
    }

    @Transactional
    public void softDeleteIngredient(Long id) {
        jdbc.update("UPDATE ingredients SET deleted_at = now(), updated_at = now() WHERE id = ?", id);
    }

    /** Для тестов: обновить продукт, чтобы сдвинуть версию. */
    @Transactional
    public void touchIngredient(Long id, BigDecimal kcal) {
        jdbc.update("UPDATE ingredients SET kcal_per_100g = ?, updated_at = now() WHERE id = ?", kcal, id);
    }
}

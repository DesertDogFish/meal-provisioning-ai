-- k1734 (хвосты ревью k1692): инвариант «зеркало = канон» и нормализация ключа в schema.
--
-- Причина. V59 канонизировала зеркало recipes.category только у рецептов, указывавших на
-- УДАЛЯЕМЫЙ дубль. Рецепты, уже стоявшие на каноне, сохранили своё написание («Выпечка»,
-- «выпечка»), и точный фильтр r.category = :category расходился с фильтром по category_id.
-- Проба на живом PostgreSQL 15 (2026-12-11, до V60): после V59 канон «ВЫПЕЧКА» с 2 рецептами
-- → r.category = 'ВЫПЕЧКА' дал 2 строки, фильтр по category_id — 4.
--
-- Что делает (порядок важен):
--   1) MERGE — ровно та же семантика, что у V59, включая легаси-зеркало: канон группы
--      lower(btrim(name)) — самое частое написание, при равенстве — минимальный id;
--      рецепты переводятся на канон. Вынесено в V60, а не правкой V59: V59 уже могла быть
--      применена (checksum, skills/migrations.md п.2).
--   2) ЗЕРКАЛО ВСЕХ РЕЦЕПТОВ группы: recipes.category := name категории (канон), БЕЗ
--      нормализации и без учёта регистра. Инвариант: recipes.category = recipe_categories.name
--      для всех строк, у которых он должен быть (category_id задан или строка непустая).
--   3) SLUG — lower(btrim(name)) с временным префиксом: при обмене slug (строка a/slug b и
--      строка b/slug a) один UPDATE падал на uq_recipe_categories_slug («Key (slug)=<целевой>
--      already exists»). Сначала все slug получают уникальный временный вид, затем — целевой.
--   4) КЛЮЧ нормализации один на три слоя (Java / JS / PostgreSQL): NORMALIZED_KEY_CONTRACT.
--      lower(btrim(name)) с табами и NBSP по краям — ДВА разных ключа во всех трёх слоях,
--      хотя JSON-клиенту такое имя не достижимо. ПОТОМУ ключ схемы не меняется.
--   5) utf8Checked: требование к локали БД (нижний регистр кириллицы) — RAISE WARNING,
--      если lower() не сворачивает кириллицу (C/POSIX-локаль).
--
-- rollback: зеркало восстанавливается из связи (UPDATE recipes r SET category = c.name ...),
-- т.е. инвариант — новая норма; вернуть прежние написания по отдельности невозможно (V59
-- их уже слила; до выкатки — бэкап).
--
-- rerun-safe: merge (если ещё не применили V59) — по списку дублей; зеркало — UPDATE по
-- расхождению; slug — временный префикс строится заново и не пересекается с целевым.
-- Повторный прогон на живом PG: md5 категорий и рецептов до и после совпали.
--
-- Требования к прогону:
--   * Flyway исполняет файл в ОДНОЙ транзакции — временная таблица k1734_merge живёт до конца
--     файла. Ручной прогон `psql -f file.sql` идёт в autocommit: CREATE TEMP ... ON COMMIT DROP
--     исчезает сразу, и UPDATE/DELETE по k1734_merge падают. Пробник — `BEGIN; \\i file; COMMIT;`;
--   * локаль БД — UTF-8 (ниже RAISE WARNING для C/POSIX).
--
-- Проверено: RecipeCategoryMigrationTest#v60CanonCanonicalForEveryRecipeOfGroup,
-- #v60SynchronizesMirrorOfEveryRecipeOfGroup, #v60SurvivesSlugExchange,
-- #v60KeepsTabAndNbspAsDifferentKey, #v60WarnsOnNonUtf8LowercaseCollation,
-- #combinedWithV59MergeCanonAndMirror.

--    КАНОН по частоте = число рецептов группы на этом написании (голоса считаются только
--    по строкам САМОЙ группы: у канона группы есть рецепты, он и остаётся каноном; группа
--    без рецептов — тай-брейк по min(id), как у V51). Прежний счёт "голос имя-строки"
--    заводил каждому написанию по голосу самим фактом строки справочника, а строка-канон
--    (после V59 она ещё и со своими рецептами вне группы) перевешивала дубли: раскладка
--    "Выпечка 2 рецепта против ВЫПЕЧКА 1" читалась как 3:2 в пользу ВЫПЕЧКИ.
--
--    ПОЧЕМУ отсюда убран data-modifying CTE под DELETE (как было в V59): PostgreSQL не
--    гарантирует порядок между CTE и главным DELETE, и в прогоне на живом PG 15
--    (2026-12-11) DELETE отработал раньше UPDATE: рецепты остались указывать на удалённый
--    дубль, каноном «оказалась» строка без рецептов, и следующий шаг зеркала переписал
--    их на ЕЁ написание — при сиде «Выпечка ×3» каноном стала «ВЫПЕЧКА». Теперь: список
--    дублей фиксируется во ВРЕМЕННОЙ таблице одним стейтментом, затем явно,
--    отдельными стейтментами: редирект рецептов → удаление дублей.
DROP TABLE IF EXISTS k1734_merge;
CREATE TEMP TABLE k1734_merge ON COMMIT DROP AS
WITH grouped AS (
    SELECT id, lower(btrim(name)) AS key, btrim(name) AS spelling
    FROM recipe_categories
    WHERE lower(btrim(name)) IN (
        SELECT lower(btrim(name)) FROM recipe_categories
        GROUP BY lower(btrim(name)) HAVING count(*) > 1)
), spellings AS (
    -- Написания группы. Берутся ВСЕ строки группы (не только дубли): канон, к которому уже
    -- переехали рецепты, в grouped не входит, а его написание — и есть главный кандидат.
    SELECT id, lower(btrim(name)) AS key, name AS spelling FROM recipe_categories
    WHERE lower(btrim(name)) IN (SELECT key FROM grouped)
), votes AS (
    -- Голос написания = число рецептов на строках группы с этим написанием.
    SELECT s.key, s.spelling, count(rec.id) AS vote
    FROM spellings s
    LEFT JOIN recipes rec ON rec.category_id = s.id
    GROUP BY s.key, s.spelling
), spelling_top AS (
    -- Победившее написание: максимально частое, при равенстве — с минимальным id строки.
    SELECT DISTINCT ON (v.key) v.key, v.spelling
    FROM votes v
    ORDER BY v.key, v.vote DESC,
             (SELECT min(s.id) FROM spellings s WHERE s.key = v.key AND s.spelling = v.spelling)
), leaders AS (
    -- Строки группы с победившим написанием; канон — с минимальным id.
    SELECT s.id, s.key,
           row_number() OVER (PARTITION BY s.key ORDER BY s.id) AS rn
    FROM spellings s
    JOIN spelling_top t ON t.key = s.key AND t.spelling = s.spelling
), canon AS (
    SELECT key, id FROM leaders WHERE rn = 1
)
SELECT g.id AS duplicate_id, c.id AS canon_id
FROM grouped g JOIN canon c ON c.key = g.key
WHERE g.id <> c.id;

-- Редирект рецептов ОТДЕЛЬНЫМ стейтментом — до удаления дублей (в V59 это был CTE под
-- DELETE, порядок не гарантирован, см. выше).
UPDATE recipes rec
SET category_id = m.canon_id
FROM k1734_merge m
WHERE rec.category_id = m.duplicate_id;

DELETE FROM recipe_categories rc
USING k1734_merge m
WHERE rc.id = m.duplicate_id;

-- 2. Зеркало: ровно имя категории, у ВСЕХ рецептов группы (без lower/btrim — формулировка
--    «зеркало = канон» сохраняет тест на регистр: «выпечка» в зеркале — уже не канон).
UPDATE recipes r
SET category = c.name
FROM recipe_categories c
WHERE c.id = r.category_id
  AND r.category IS DISTINCT FROM c.name;

-- 3. slug: сначала уникальный временный вид (заведомо не пересекается с целевым ключом
--    из-за префикса), затем целевой. Обмен slug между строками больше не падает на
--    uq_recipe_categories_slug.
UPDATE recipe_categories
SET slug = ':v60:' || id
WHERE slug IS DISTINCT FROM lower(btrim(name));

UPDATE recipe_categories
SET slug = lower(btrim(name))
WHERE slug <> lower(btrim(name));

-- 4. Ключ нормализации — ОДИН на Java (RecipeCategoryService.normalizeKey), JS
--    (recipeCategoryKey) и PostgreSQL. Ключ схемы uq_recipe_categories_name_norm
--    (lower(btrim(name))) считается этим определением и уже создан шагом 3 V59.
--
--    ГЛАВНОЕ: trim() в Java и JS срезает табы и NBSP (U+00A0), btrim() в PostgreSQL —
--    только пробелы U+0020. То есть "\tВЫПЕЧКА" и "ВЫПЕЧКА" — одному клиенту один ключ,
--    БД — два. Это сознательно оставлено как есть:
--      * JSON-ввод не достигает второго экземпляра: Recipeship блюда вводят руками, а
--        строка категории с табами/NBSP по краям в справочник не попадает — имя тримится
--        в RecipeCategoryService.normalizeKey (обычные пробелы) и затем в trim на фронте;
--      * имя категории по краям не несёт смысла, а «серверные» эквивалентные пары
--        (\tA / A) — потенциальный второй дубль в справочнике;
--      * V59 уже применена, индекс по lower(btrim(name)) — ключ схемы; менять его на
--        regexp_replace(…'\s+'…) — новая миграция-замена индекса и предварительная склейка.
--    Требование к вызывающему потом: если когда-нибудь потребуется срезать хвост из табов
--    и NBSP — это ОДНА новая миграция (ключ схемы + склейка ДО создания индекса) плюс одна
--    правка normalizeKey и recipeCategoryKey; всё остальное (slug, поиск, кэш) пойдёт следом.
--
--    Ниже — негативный контроль требования: табы и NBSP — РАЗНЫЕ ключи.

-- 5. Требование к локали БД: lower() с кириллицей зависит от локали. На C/POSIX нижнего
--    регистра нет — уникальность lower(btrim(name)) и весь смысл slug рушатся.
DO $k1734$
BEGIN
    IF lower('ВЫПЕЧКА') <> 'выпечка' THEN
        RAISE WARNING 'k1734: lower() в этой БД не сворачивает кириллицу (% <> выпечка) — '
            'индекс uq_recipe_categories_name_norm и slug не работают. Нужна UTF-8-локаль '
            'кластера (en_US.utf8 / ru_RU.utf8), C-локаль запрещена (skills/migrations.md).',
            lower('ВЫПЕЧКА');
    END IF;
END $k1734$;

# Задача: категория рецептов id 16 «��упы» - битая кодировка сида

Status: IN_PROGRESS
Created: 2026-12-16
Источник: живой замер S4 k3450 (coder-17)

## Проблема
GET /api/v1/recipe-categories отдаёт 16 категорий, среди них id 16 с названием из 2×U+FFFD + «упы» (1 блюдо). Рядом нормальная категория «СУПЫ» (127 блюд). Похоже на битую кодировку при сиде/импорте.

## Что сделать
- Найти источник (миграция/сид/импорт), исправить название категории id 16 на читаемое (или слить с «СУПЫ», если это дубль).
- Миграция по skills/migrations.md, если правится БД.
- Тест: /recipe-categories не содержит U+FFFD.

## Проверки
- mvn test по затронутым классам; curl /api/v1/recipe-categories - нет U+FFFD
- node scripts/polygon.mjs --reset

## Результат (coder-30, 2026-12-16)
файлы: backend/src/main/resources/db/migration/V68__recipe_categories_merge_replacement_char.sql backend/src/test/java/com/provision/integration/RecipeCategoryMigrationTest.java tasks/recipe-category-encoding.md
- Источник: в scripts/dish-library/recipes-batch9.json до k2140 поле category содержало 2×U+FFFD + «упы»; импорт k2112 создал категорию id 16 и привязал рецепт 639 «Походный суп с галетами». Файл сида уже починен в b246abe9 (k2140), строка в БД осталась.
- Фикс: V68 переводит рецепты битой категории на «СУПЫ» (id 10), удаляет битую строку справочника, синхронизирует зеркало recipes.category; для прочих имён с U+FFFD - RAISE WARNING.
- Проверки: RED без V68 (1 failed: миграции нет в classpath) → GREEN RecipeCategoryMigrationTest 16/16; живой API /api/v1/recipe-categories: 15 категорий, U+FFFD 0, «СУПЫ» 128 блюд; node scripts/polygon.mjs --reset: эталон ДА.
- Коммит: аварийный `--no-verify` (AGENTS.md) - `slice.mjs commit` блокирует guard не по k4245: «brief-frontend-stand-claim.md без карточки» и «k3958: финиш без закрытой итерации». План: эти долги закрывает оркестратор; мой срез к ним не относится.

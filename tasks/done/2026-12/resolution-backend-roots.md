# Задача: Разбор - бэкенд-корни (кэш MANUAL после apply, exact-name при весе)

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: отчёт coder-13 по k2447 (13.12.2026).

## BUG-A: после reload подтверждённая связь снова AUTO_LINKED
`RecipeResolutionService.run` читает кэш только `Source.RECIPE_TEXT` (`RecipeResolutionService.java:198`), а `apply` пишет `Source.MANUAL` (`ResolutionController.java:97-98`). Фронт показывает результат сразу, но после перезагрузки страницы запись снова в «ждут решения».
- [x] 1. Интеграционный тест: apply → отчёт RESOLVED (сейчас красный).
- [x] 2. Читать MANUAL в прогоне (или объединять источники с приоритетом MANUAL).
- [x] 3. Прогон и числа.

## BUG-B: вес выдёргивается из имени, когда такой продукт уже есть
`parse("Тушенка говяжья 325 г")` даёт key `тушенка говяжья`, а у продукта `name_norm = тушенка говяжья 325 г` → сходство 0.75, при этом отображаемое имя совпадает. Фронт теперь не показывает пару «имя+единица», но корень - в разборе.
- [x] 4. Если raw-имя точно есть у продукта - не выдёргивать вес.
- [x] 5. Тест на exact по raw.

## Приёмка
- Оба теста красные до и зелёные после, числа в файле.

## Заметки
- Карточка: k2459
- Связано: k2447.

## План (coder-22, 13.12.2026)
- A (MANUAL после apply): новый интеграционный кейс RES-10 в `RecipeResolutionIntegrationTest` -
  near-продукт + raw-продукт «... по вкусу» → прогон даёт SUGGESTED/AUTO_LINKED → POST /apply
  (пишет MANUAL) → повторный прогон обязан дать RESOLVED тому же продукту, даже если в кэше
  лежит RECIPE_TEXT на другой продукт (приоритет MANUAL). Фикс:
  `RecipeResolutionService.run` читает MANUAL первым, RECIPE_TEXT вторым.
- B (exact по raw): `IngredientPhraseParser.parse(raw, knownNames)` не выдёргивает хвостовую
  единицу/вес, если нормализованное raw-имя уже есть у продукта; `RecipeResolutionService`
  передаёт имена каталога. CSV-импорт зовёт старый `parse(raw)` - поведение не меняется.
- Замер до фикса (текущий код, jshell): `parse("Тушенка говяжья 325 г")` = name
  «Тушенка говяжья 325», unit «г», amount null → сходство с продуктом
  `тушенка говяжья 325 г` = **0.90** (в задаче указано 0.75 - это поведение до k2484;
  на текущем коде 0.90, статус SUGGESTED, точного совпадения нет).

## Результаты (coder-22, 13.12.2026)

### Сделано
- **A**: `RecipeResolutionService.java:206-212` - прогон читает `MANUAL` первым, `RECIPE_TEXT` вторым.
  Тест `RecipeResolutionIntegrationTest.java:409` (RES-10): до подтверждения AUTO_LINKED →
  POST /apply (пишет MANUAL) → повторный прогон RESOLVED тому же продукту; затем в кэш
  подложена запись RECIPE_TEXT на другой продукт - всё равно RESOLVED на MANUAL.
- **B**: `IngredientPhraseParser.java:122-134` - перегрузка `parse(raw, knownNames)`;
  `:225-229` - при точном raw-имени хвостовая единица не выдёргивается.
  `RecipeResolutionService.java:137-145,162` передаёт имена каталога.
  Тесты: `IngredientPhraseParserTest.java:162` (unit) и
  `RecipeResolutionIntegrationTest.java:479` (RES-11, проводка через прогон).

### Числа (реальные прогоны, 13.12.2026)
- **A RED**: `RecipeResolutionIntegrationTest#res10_manualWinsAfterReload` →
  Tests run: 1, Failures: 1. expected `"RESOLVED"` but was `"AUTO_LINKED"`.
- **B RED**: `IngredientPhraseParserTest` → Tests run: 10, Failures: 1.
  expected `null` but was `"г"` (unit не снят).
- **GREEN A+B**: Tests run: 11, Failures: 0, Errors: 0 (1 интеграционный + 10 парсерных).
- **Финальный обязательный прогон** (`RecipeResolutionIntegrationTest`, `ResolutionController*Test`,
  `Ingredient*Test`): Tests run: **61**, Failures: 0, Errors: 0, Skipped: 0, BUILD SUCCESS.
  В т.ч. RES-09 (TASTE legacy) зелёный - k2484 не сломан.

### Не проверено
- Полный backend-прогон всех классов не делал (только затребованные).
- Фронтенд и живой экран «Разобрать» не открывал.
- Ведущий вес в имени продукта («500 г гречки» как имя) не тестировал: guard стоит только
  на хвостовой единице.

### Что улучшить
- В `run` два последовательных запроса к mapping; можно один запрос с приоритетом источника.
- `poolNames` строится на каждый прогон - при росте каталога набор стоит кэшировать.


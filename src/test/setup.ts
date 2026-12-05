/**
 * Общий setup-файл Vitest (`setupFiles` в vitest.config.ts).
 *
 * 1) IndexedDB. happy-dom НЕ реализует IndexedDB, а приложение (Dexie `ProvisionDB`)
 *    на каждом монтировании читает токены/профиль через `db/authStorage.ts`.
 *    Без полифила vitest печатал «Unhandled Rejection: DatabaseClosedError:
 *    MissingAPIError IndexedDB API missing» и валил прогон (8 ошибок в
 *    Layout.test.tsx / RecipesPage.editIngredient.test.tsx), хотя сами тесты
 *    зелёные. `fake-indexeddb/auto` ставит IndexedDB глобально — те же базы,
 *    что и в файлах, где полифил импортировали точечно. Полифил ставится ДО
 *    matcher'ов, чтобы базы были готовы к первому же импорту модулей приложения.
 *
 *    Побочный эффект: тесты, которые импортировали `fake-indexeddb/auto` сами
 *    (19 файлов), больше в нём не нуждаются — импорт остаётся безвредным.
 *
 * 2) jest-dom. Runtime-матчеры (toBeInTheDocument и т. п.). ТИПЫ матчеров
 *    подключаются отдельно — `src/test/jest-dom.d.ts`
 *    (`import '@testing-library/jest-dom/vitest'`): точка входа
 *    `@testing-library/jest-dom` расширяет namespace `jest`, а не `Assertion`
 *    из 'vitest', поэтому типы не подхватывались компилятором.
 */
import 'fake-indexeddb/auto';

import '@testing-library/jest-dom';

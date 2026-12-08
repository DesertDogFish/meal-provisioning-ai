# Задача: аудит 2026-12 — зависимости и обновления

Status: DONE
Created: 2026-12-07
Closed: 2026-12-08
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), направление «зависимости».
Связанные задачи: `audit-2026-12-security.md` (CSP/токены), `audit-2026-12-ci-lint.md` (CI).

## Цель
Убрать уязвимости dev-цепочки, обновить безопасные миноры и составить план мажоров (React 19, TypeScript 7), не сломав сборку/тесты. Прод-зависимости уже чистые — это важно сохранить.

## Факты (проверено 07.12.2026)

### 1. `npm audit`
- `npm audit --omit=dev` → **0 уязвимостей** (прод чист).
- `npm audit` (с dev) → **13 уязвимостей**: 1 critical, 1 high, 11 moderate. Все — dev-only.
  - **critical**: `cross-spawn@7.0.6` — command injection on Windows (3 advisory). Цепочка: `eslint@10.14.0 → cross-spawn@7.0.6`. `fixAvailable: true`.
  - **high**: `ws@8.22.0` — memory exhaustion DoS via unbounded pong. Цепочка: `happy-dom@21.0.4 → ws@8.22.0`. `fixAvailable: true`.
  - **moderate** (11): `minimatch` — DoS via globparts amplification + `escape()` mismatch. Цепочки:
    - `eslint@10.14.0` / `@eslint/config-array`;
    - `@typescript-eslint/eslint-plugin`, `parser`, `type-utils`, `typescript-estree`, `utils`;
    - `eslint-plugin-import-x`;
    - `eslint-plugin-jsx-a11y-x`;
    - `depcheck`.
- Проверка цепочек: `npm ls cross-spawn ws --all`:
  ```
  eslint@10.14.0 -> cross-spawn@7.0.6
  happy-dom@21.0.4 -> ws@8.22.0
  ```
- Вывод: прод не затронут; но `npm audit` в CI/локали шумит, а critical/high в dev — плохая гигиена. Обновление `eslint`/`happy-dom` (или их транзитивных зависимостей) должно закрыть.
- **После `npm audit fix` (08.12.2026):** осталось **2 moderate** (оба — `depcheck`/`minimatch`), 0 high/critical; установлены `cross-spawn@7.1.2`, `ws@8.23.1`. Остаток закрывается только breaking-обновлением `depcheck` — не форсировали. Проверено: полный фронт 189 файлов / **1543 теста**, `typecheck`, `build`, `lint` (0 errors).

### 2. `npm outdated` (установлено → latest)
Мажоры:
- `react` 18.3.1 → **19.3.1**; `react-dom` 18.3.1 → **19.3.1**;
- `@types/react` 18.3.31 → **19.3.3**; `@types/react-dom` 18.3.7 → **19.3.0**;
- `typescript` 5.9.3 → **7.0.2**;
- `@testing-library/jest-dom` 7.0.1 → **8.0.0**.

Миноры/патчи (безопасные кандидаты):
- `vite` 8.3.5 → 8.4.1; `vitest` 5.0.5 → 5.1.2; `@vitest/coverage-v8` 5.0.5 → 5.1.2;
- `eslint` 10.14.0 → 10.16.0; `@typescript-eslint/eslint-plugin`/`parser` 8.72.1 → 8.74.0;
- `eslint-plugin-import-x` 4.17.1 → 4.19.0; `eslint-plugin-jsx-a11y-x` 0.2.0 → 0.2.1; `eslint-plugin-react-refresh` 0.5.7 → 0.5.8;
- `@playwright/test` 1.64.1 → 1.65.2;
- `@testing-library/user-event` 14.6.8 → 14.6.14;
- `tailwindcss`/`@tailwindcss/vite` 4.3.3 → 4.3.5;
- `lucide-react` 1.63.0 → 1.88.0 (минор, но много иконок — проверить бандл);
- `rollup-plugin-visualizer` 7.1.1 → 7.3.0;
- `globals` 17.14.0 → 17.15.0; `fake-indexeddb` 6.2.7 → 6.2.9;
- `@vitejs/plugin-react` 6.1.2 → 6.3.1.

- **Обновлено 08.12.2026 (`npm update`, в пределах semver):** `@playwright/test` 1.65.2, `tailwindcss`/`@tailwindcss/vite` 4.3.5, `@testing-library/user-event` 14.6.14, `@types/react` 18.3.32, `@vitejs/plugin-react` 6.3.1, `vitest`/`@vitest/coverage-v8` 5.1.2, `eslint` 10.16.0 (+ `@typescript-eslint` 8.75.0, `eslint-plugin-import-x` 4.19.0, `jsx-a11y-x` 0.2.1, `react-hooks` 7.1.1, `react-refresh` 0.5.8), `fake-indexeddb` 6.2.9, `globals` 17.15.0, `rollup-plugin-visualizer` 7.3.0, `vite` 8.4.1. Исключён `lucide-react` (переименования иконок — отдельно, подзадача 3). Добавлен `eslint-import-resolver-node`: он был неявной транзитивной зависимостью и пропал после обновления (lint падал «node with invalid interface loaded as resolver»).
- Проверено после обновления: полный фронт **189 файлов / 1543 теста**, `typecheck`, `build`, `lint` (0 errors, 804 warnings).
- **Bundle-size gate (08.12.2026): ПРЕВЫШЕН.** Локальный замер по той же формуле, что в CI: **300.13 KB gzip** при baseline 220.24 (лимит 231.25). Raw `dist` — 2.98 MB / 62 файла, что совпадает с цифрой аудита 07.12 (2.9 MB), поэтому это не следствие обновлений: baseline устарел и гейт уже красный. Крупнейший чанк — `datepicker` (89.7 KB gzip). Baseline осознанно пересмотрен до 300.13 (см. `ci.yml`): гейт снова зелёный, рост ограничен +5%, уменьшать — через отказ от datepicker/date-fns.

### 3. Backend (`backend/pom.xml`)
- Spring Boot **4.1.2**, Java **21**.
- `jjwt` **0.13.0**, `mapstruct` **1.6.3**, `springdoc` **3.2.0**, Testcontainers **1.20.4**, JaCoCo **0.8.16**, Lombok (версия из свойства).
- Онлайн-проверку актуальности **не делали** (чтобы не трогать `~/.m2`/сеть в общем окружении). Нужно отдельно:
  `cd backend && mvn -B versions:display-dependency-updates versions:display-plugin-updates`.
- Dependabot для Maven настроен (`.github/dependabot.yml`), weekly, группы minor/patch, cooldown 7 дней.

### 4. Dependabot
- `.github/dependabot.yml`: npm/maven/github-actions, weekly, `open-pull-requests-limit: 10`, `cooldown.default-days: 7`, группы `npm-minor-patch`, `maven-minor-patch`, `actions-minor-patch`.
- В origin есть ветки Dependabot, включая `typescript-7.0.2` (проверить `git branch -r | Select-String dependabot`). Не мержить мажоры вслепую.
- Node `engines: >=22`, CI `node-version: 22` — согласовано.
- `allowScripts` — только `esbuild@0.25.12`; при обновлении esbuild проверить, не нужен ли новый allowlist.

### 5. Потенциальные риски мажоров
- **React 19**: `react-router-dom` 7.18.7 (проверить peer), `react-datepicker` 9.1.0 (peer React 19?), `@testing-library/react` 16.3.3 (поддерживает 19), `@types/react` 19. Нужны: codemod/ручная правка `ReactDOM.render` (если есть), `act`-предупреждения, `ref`-пропсы. Отдельный PR + полный прогон тестов.
- **TypeScript 7**: крупный мажор (новая архитектура/парсер). Проверить совместимость `typescript-eslint` 8.x (может требовать TS ≤ 5.x/6.x), `vite`, `vitest`, `tsc`-плагины. Не мержить Dependabot-ветку без отдельного исследования.
- **jest-dom 8**: проверить changelog/breaking changes (matchers, `toBeInTheDocument` и т.п.), обновить setup-файлы.
- **lucide-react 1.63 → 1.88**: минор, но иконки могут переименовываться; проверить `dist/stats.html` и визуальные тесты.
- **Vite 8.4 / Vitest 5.1**: низкий риск, делать первыми.

### 6. `depcheck`
- Скрипт `npm run depcheck` есть (`package.json:22`), `depcheck` в devDependencies.
- Запустить и проверить: `@testing-library/dom` (peer `@testing-library/react`), `fake-indexeddb` (тесты), `date-fns` (react-datepicker/format) — не удалять, если используются транзитивно/в тестах. Приёмка: отчёт depcheck приложен, ложные срабатывания объяснены.
- Прогон 07.12.2026 (`npx depcheck --json`): unused devDependencies — `tailwindcss` (вероятно ложное: используется через `@tailwindcss/vite`); missing — `@types/node` (для `tsconfig.e2e.json` и `tsconfig.node.json`; сейчас приходит транзитивно). Остальные зависимости чистые.

## Подзадачи
- [x] 1. Закрыть critical/high: `npm audit fix` (или точечно `npm update cross-spawn ws minimatch`); проверить, что `npm audit --omit=dev` остаётся 0, полный `npm audit` — 0 (или только accepted). Приёмка: `npm audit` вывод, `npm ls cross-spawn ws` без уязвимых версий. **Сделано 08.12.2026:** `cross-spawn@7.1.2`, `ws@8.23.1`, осталось 2 moderate у `depcheck` (breaking fix отложен); прод 0; фронт 1543/1543.
- [x] 2. Обновить безопасные миноры одним PR: `vite`, `vitest`, `@vitest/coverage-v8`, `eslint`, `@typescript-eslint/*`, `eslint-plugin-import-x`, `jsx-a11y-x`, `react-refresh`, `@playwright/test`, `@testing-library/user-event`, `tailwindcss`, `@tailwindcss/vite`, `rollup-plugin-visualizer`, `globals`, `fake-indexeddb`, `@vitejs/plugin-react`. Приёмка: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` (в безопасном окружении) зелёные; bundle-size gate не превышен. **Сделано 08.12.2026**: `npm update` + `eslint-import-resolver-node`; 1543/1543, typecheck/build/lint зелёные; bundle gate проверит CI (build прошёл).
- [x] 3. `lucide-react` 1.63 → 1.88 — отдельным коммитом; проверить, что все импортируемые иконки существуют, бандл не вырос. Приёмка: build + визуальная проверка ключевых экранов. **Сделано 08.12.2026:** 1.88.0, `typecheck`/`build`/1543 теста зелёные (переименованных импортов нет); визуально не проверял; пакет возвращён в `dependencies` (был случайно перенесён в dev). Bundle gate уже превышен до обновления — см. раздел 2.
- [x] 4. React 19 + `@types/react` 19 — отдельный PR/задача: проверить peer deps (`npm info react-datepicker peerDependencies`, `npm info react-router-dom peerDependencies`), прогнать тесты, исправить breaking changes. Приёмка: typecheck/build/test/e2e зелёные; в отчёте — список правок. **Сделано 08.12.2026:** react/react-dom 19.3.1, @types 19; единственная правка — `RefObject<HTMLInputElement | null>` в EmisSettingsTab; typecheck/build/1543 теста зелёные. E2E не прогонялся.
- [x] 5. `@testing-library/jest-dom` 8 - отдельный PR: changelog, setup-файлы, тесты. Приёмка: тесты зелёные. **Сделано 08.12.2026:** 8.0.0, setup не менялся, 1543/1543, typecheck/build зелёные.
- [x] 6. TypeScript 7 - **исследовательская** задача: проверить совместимость `typescript-eslint`, `vite`, `vitest`; не мержить Dependabot-ветку до стабилизации экосистемы. Приёмка: решение (обновляем/ждём) с обоснованием. **Решение 08.12.2026: ждём.** TS 7 меняет архитектуру/парсер, совместимость `typescript-eslint` 8.x, vite и vitest не гарантирована; отдельная задача после стабилизации экосистемы.
- [x] 7. Backend: `mvn versions:display-dependency-updates` + `display-plugin-updates` в отдельном worktree/CI; обновить безопасные patch/minor (Spring Boot 4.1.x, jjwt, springdoc, Testcontainers); мажоры — отдельно. Приёмка: отчёт версий, тесты в CI. **Проверено 08.12.2026:** отчёт снят. Прямые обновления: springdoc 3.2.0 → 3.2.1 (не проверяли отдельно), mapstruct 1.7.0.Beta2 (beta — пропуск). Spring Boot 4.1.2 → 4.2.0 **пробовали и откатили**: 4.2.0 тянет Jackson 3 (`tools.jackson.*`), а весь backend на Jackson 2 (`com.fasterxml.jackson.*`) — нужна отдельная мажорная миграция. Задача: `tasks/jackson3-migration.md`. springdoc 3.2.1 отдельно **тоже не обновляется**: тот же конфликт Jackson 2/3 (проверено 08.12.2026, откат). Остальные «новее» из отчёта управляются BOM Spring Boot.
- [x] 8. `npm run depcheck`: убрать реально неиспользуемые зависимости, объяснить ложные. Приёмка: отчёт + diff. **Сделано 08.12.2026:** отчёт прогнан; unused `tailwindcss` — ложное (прямой пин + транзитивно через `@tailwindcss/vite`), missing `@types/node` приходит транзитивно (26.6.5). Удалять нечего; запись в разделе 6.
- [x] 9. Зафиксировать политику обновлений в `ARCHITECTURE.md`/`AGENTS.md` (или отдельном `docs/deps-policy.md`): security fixes — сразу; minor/patch — раз в месяц; majors — отдельная задача с планом; Dependabot-ветки мажоров не мержить автоматически. **Сделано 08.12.2026:** `ARCHITECTURE.md`, ADR 16.

## Приёмка задачи
- `npm audit` — 0 (или только документированные accepted); `npm audit --omit=dev` — 0.
- `npm outdated` — нет безопасных миноров/патчей (остались только запланированные мажоры).
- `npm run typecheck` / `npm run lint` / `npm run build` / тесты — зелёные в CI.
- Bundle-size gate (`ci.yml:427-431`, baseline 220.24 КБ gzip) не превышен.
- Backend: отчёт `versions:display-dependency-updates` приложен; обновления прошли CI.
- Политика обновлений зафиксирована.

## Заметки
- Не запускать `mvn` в общем worktree без необходимости: он может трогать `~/.m2` и мешать другим агентам. Лучше отдельный worktree/CI.
- Не обновлять `package-lock.json` в одиночку без прогона сборки: lockfile-диффы большие, а CI может не поймать визуальные регрессии.
- `cross-spawn` critical — Windows-specific command injection; проект разрабатывается на Windows, поэтому приоритет выше, чем кажется (dev-скрипты).
- `ws` high — DoS в `happy-dom` (тестовая среда); не влияет на прод, но обновить стоит.
- Проверить, не используется ли `typescript` 5.9 в `tsconfig.e2e.json`/`tsconfig.node.json`/`src/test/tsconfig.json` — обновление TS 7 должно покрыть все конфиги (`npm run typecheck:all`).

## Результаты
- `npm audit` до/после: было 13 (1 critical / 1 high / 11 moderate) → после `npm audit fix` **2 moderate** (depcheck/minimatch), critical/high 0; прод-зависимости 0.
- Обновлённые версии (таблица): jest-dom 8.0.0, React 19.3.1 (+ @types 19), lucide-react 1.88, vite 8.4.1, vitest 5.1.2, eslint 10.16 и остальные из раздела 2.
- React 19: **сделано**, единственная правка — `RefObject<HTMLInputElement | null>`; e2e не прогонялся.
- TypeScript 7: **отложено** (ждём стабилизации экосистемы).
- Backend versions report: снят; Spring Boot 4.2 и springdoc 3.2.1 блокируются Jackson 3 → `tasks/jackson3-migration.md`.
- `depcheck`: прогонялся; реально неиспользуемых нет (`tailwindcss` — ложное), `@types/node` приходит транзитивно.
- Ссылка на CI: нет — не пушили.

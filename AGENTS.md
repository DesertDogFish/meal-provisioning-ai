# AGENTS.md — продуктовая памятка

Планировщик питания для походов: каталог блюд и продуктов, меню по дням и приёмам, закупки,
стоимость и калорийность. SPA (React + TypeScript) + REST (Spring Boot) + PostgreSQL.

## Документация

- [README.md](README.md) — стек, запуск, тестирование, обзор API.
- [ARCHITECTURE.md](ARCHITECTURE.md) — контракты, формулы, схема данных, ADR продукта (1–19).
- [backend/README.md](backend/README.md) — устройство бэкенда, конфигурация, эндпоинты.
- [docs/e2e.md](docs/e2e.md) — E2E-стенды, порты, запуск Playwright.
- [provisions/design-pack/](provisions/design-pack/) — дизайн-система; макеты — `provisions/design-lab/`.
- Продуктовые памятки: [domain-rules](skills/domain-rules.md), [coding-rules](skills/coding-rules.md), [migrations](skills/migrations.md), [design-parity](skills/design-parity.md), [port-mock](skills/port-mock.md), [port-review](skills/port-review.md), [docs-sync](skills/docs-sync.md), [mock-port](skills/mock-port/SKILL.md).

## Стек

- Frontend (корень репозитория): React 19 + TypeScript 5.7, Vite 8, Tailwind CSS 4, React Router 7, Dexie; Node.js ≥ 22. Источник версий — `package.json`.
- Backend: Spring Boot 4.2, Java 21, PostgreSQL 15, Flyway, Spring Data JPA/Hibernate, Spring Security (JWT), springdoc-openapi. Источник версий — `backend/pom.xml`.
- Тесты: Vitest + Testing Library, Playwright; JUnit 5 + AssertJ + Mockito + MockMvc, Testcontainers. Паритет mock↔real — `npm run test:contract`.

## Структура

```text
src/          фронтенд: api, components, pages, hooks, offline, sync, db, utils
backend/      Spring Boot: src/main/java/com/provision, миграции — src/main/resources/db/migration
e2e/          Playwright-сценарии
scripts/      продуктовые раннеры: backend.mjs, polygon.mjs, parity, сиды
public/       статика; provisions/ — дизайн-система и макеты; semgrep/ — правила Semgrep
docs/         e2e, примеры CSV; .github/ — CI и dependabot
```

## Продуктовые инварианты

- **Снепшоты (ADR-2):** поход не ссылается на глобальный справочник; приёмы указывают на trip-scoped копии блюд и продуктов, цены заморожены на дату старта похода.
- **Деньги и ккал (ADR-10):** считает сервер, клиент только форматирует. Исключения — preview в админ-редакторах и live-итоги модалок до сохранения.
- **Mock ↔ real (ADR-1):** формы ответов совпадают; прод работает только с real, mock допустим в dev или с явным `VITE_ENABLE_MOCK=true`.
- **Хранение (ADR-9):** данные похода — на сервере; localStorage — только кэш и буфер офлайн-записи.
- **Границы слоёв:** бэкенд — ADR-18 и `backend/src/test/java/com/provision/ArchitectureBoundariesTest.java`; фронтенд — карта слоёв в `eslint.config.js`.

## Команды

Из корня репозитория:

```bash
npm ci
npm run dev                 # фронтенд: http://localhost:5173
npm run build               # сборка Vite
npm run typecheck:all       # TypeScript: app + e2e + node
npm run lint                # ESLint, в том числе границы слоёв фронтенда
npm test                    # Vitest
npm run test:coverage       # покрытие per-file
npm run test:contract       # контракты mock ↔ real
npm run test:e2e            # Playwright; стенды и браузеры — docs/e2e.md
```

Бэкенд (из каталога `backend/`):

```bash
mvn test                    # весь набор; интеграционные — Testcontainers или LocalPgFallback
mvn test -P fast            # быстрый профиль без интеграционных
mvn spring-boot:run         # локальный запуск
```

## Окружение

- **Весь стек в Docker:** `docker compose up --build` из корня (postgres + backend + nginx-frontend). Бэкенд наружу не публикуется; отладка на `:8080` — overlay `docker-compose.debug.yml`.
- **Переменные окружения:** шаблон — `.env.example`; `JWT_SECRET` обязателен (fail-fast). Spring сам `.env` не подхватывает: экспортируй переменные в процесс. PowerShell: `Get-Content ..\.env | ForEach-Object { if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') { [Environment]::SetEnvironmentVariable($matches[1], $matches[2].Trim('"'), 'Process') } }`; git-bash: `set -a; . ../.env; set +a`.
- **Maven на Windows:** из git-bash `mvn` из PATH падает с `ClassNotFoundException` — запускай из `backend/` через `cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=ИмяКласса -DfailIfNoSpecifiedTests=false"`.
- **Docker:** проверяй `docker info`, а не предполагай. Нет демона — не запускай Testcontainers-классы и тяжёлый `mvn test`; бери точечные unit-тесты, а непроверенное честно помечай «не запускалось».
- **Кодировка:** файлы с кириллицей — только UTF-8; PowerShell `Get-Content`/`Out-File` без явной кодировки дают mojibake.

## Данные

- Походы владельца (id 1 «Осенний Кавказ», id 2 «Яхта Хорватия») — только чтение.
- Живые проверки — только в служебном походе id 37 «AGENT TEST — полигон агентов»; после проверки вернуть эталон: 0 чеков, 0 отметок, 1 приём пищи.

## Внешние контракты

- Мобильное приложение — соседний репозиторий `../meal-provisioning-mobile` (Capacitor 7, WebView-origin `https://localhost`): не менять его без просьбы владельца и не ломать контракт (CORS mobile-origins; `connect-src` патчится `pull-web.ps1`).

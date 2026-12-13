# Meal Provisioning AI

Система планирования питания для походов — веб-приложение для управления каталогом блюд, планирования походов, расчёта закупок, стоимости и калорийности еды.

## Возможности

- **Каталог блюд и продуктов**: управление рецептами, ингредиентами, категориями и ценами
- **Походы**: создание и управление походами с днями и приёмами пищи
- **Расчёт закупок**: автоматический расчёт состава закупки на основе меню, с учётом упаковок и цен
- **Контроль калорийности**: учёт калорийности блюд и продуктов
- **ЕМИСС интеграция**: загрузка и синхронизация данных из Росстата
- **Админка**: управление каталогом, импорт/экспорт данных, настройка интеграций

## Стек

### Frontend
- React 19.3.1 + TypeScript 5.7.0
- Vite 8.3.5 как сборщик
- Tailwind CSS 4.1.7 для стилей
- React Router 7.18.7 для навигации
- React DatePicker для выбора дат
- Dexie.js для IndexedDB (тесты)
- Vite для dev-сервера, Playwright для E2E-тестов

### Backend
- Spring Boot 4.2.0, Java 21
- PostgreSQL 15 как БД
- Spring Data JPA + Hibernate
- Spring Security с JWT аутентификацией
- Flyway для миграций БД
- springdoc-openapi (Swagger в dev)
- Open Food Facts интеграция
- ЕМИСС API интеграция (Росстат)

## Структура проекта

```
meal-provisioning-ai/
├── backend/           # Spring Boot бэкенд
│   ├── src/main/java/com/provision/
│   │   ├── config/      # SecurityConfig, JwtProperties, AsyncConfig
│   │   ├── controller/  # REST-контроллеры
│   │   ├── dto/         # request/response контракты
│   │   ├── entity/      # JPA-сущности (recipes, ingredients, trips)
│   │   ├── service/     # бизнес-логика
│   │   └── repository/  # Spring Data JPA репозитории
│   └── src/main/resources/db/migration/  # Flyway миграции
├── frontend/          # React + TypeScript фронтенд
│   ├── src/
│   │   ├── api/         # API клиент
│   │   ├── components/  # React компоненты
│   │   ├── pages/       # страницы
│   │   ├── stores/      # стейты (Zustand)
│   │   └── utils/       # утилиты
│   └── package.json
└── scripts/           # служебные скрипты
```

## Запуск

### Локально (без Docker)

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```
Откроется http://localhost:5173

**Backend:**
1. PostgreSQL 15: создайте БД `provision`
2. Настройте переменные окружения:
```bash
export JWT_SECRET=$(openssl rand -base64 48)
export SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/provision
export SPRING_DATASOURCE_USERNAME=provision
export SPRING_DATASOURCE_PASSWORD='<пароль>'
export SPRING_PROFILES_ACTIVE=dev
export SEED_DEMO_USERS=true
cd ../backend
mvn spring-boot:run
```
API будет доступен на http://localhost:8080/swagger-ui.html (dev)

### Через Docker Compose

В корне репозитория:
```bash
docker compose up --build
```

Память и объём выгрузки ЕМИСС настраиваются через переменные:
- \`BACKEND_MEM_LIMIT=1g\` (по умолчанию)
- \`JAVA_OPTS="-XX:MaxRAMPercentage=70.0 ..."\`

## Тестирование

**Frontend:**
```bash
cd frontend
npm run test               # unit-тесты
npm run test:e2e           # E2E-тесты (Playwright)
npm run typecheck          # TypeScript проверка
npm run lint               # ESLint
```

**Backend:**
```bash
cd backend
mvn test                   # все тесты
mvn test -P fast           # быстрый гейт (без интеграционных)
mvn test -Dtest='*IntegrationTest'  # только интеграционные
```

## API Endpoints

Основные эндпоинты доступны по адресу http://localhost:8080/api/v1

- `POST /api/v1/auth/register|login|refresh|logout` — аутентификация
- `GET|POST /api/v1/trips` — походы
- `GET|POST /api/v1/trips/{id}/days/{dayId}/meals` — приёмы пищи
- `GET /api/v1/recipes` — каталог блюд
- `GET /api/v1/prices` — цены ингредиентов
- `GET /api/v1/admin/products` — админка продуктов
- `GET /api/v1/admin/recipes/import` — импорт рецептов из URL
- `GET /api/v1/admin/products/import` — импорт продуктов из CSV

Полный список эндпоинтов и документация Swagger доступны в dev-профиле.

## Документация

- `ARCHITECTURE.md` — архитектура, контракты, ADR
- `backend/README.md` — подробное описание бэкенда
- `AGENTS.md` — инструкции для AI-агентов
- `skills/` — инструкции по сценариям работы

## Лицензия

[Укажите лицензию, если есть]
---

## Skills — инструкции для агентов (читать только нужный файл)

| Что делаешь | Читай |
|---|---|
| Любая работа в репо (всегда первым) | `../AGENTS.md` (короткий) |
| Любая работа: как принимать решения | `principles.md` |
| Карточка → разработка → ревью → закрытие | `kanban-workflow.md` |
| Создать задачу / пачку багов | `create-task.md` |
| Чинить баг | `fix-bug.md` |
| Запускать тесты (backend/frontend) | `testing.md` |
| Критичные тесты при разработке / задача на покрытие | `test-task.md` |
| Закрыть задачу, отчёт | `close-task.md` |
| Новая миграция БД | `migrations.md` |
| Править документацию / новый MD | `docs-sync.md` |
| Писать код (правила качества R1–R12) | `coding-rules.md` |
| Трогать домен: походы, цены, снепшоты, mock | `domain-rules.md` |
| Проверить экран на паритет с макетом | `design-parity.md` (гейт — `scripts/parity`) |
| Перенести экран макета на прод | `port-mock.md` |
| Нужен инструмент/плагин/скилл или оптимизация процесса | `research-tools.md` |
| Мой мандат и правила оркестрации | `orchestrator.md` |
| Режим оркестратора в DSH: пресет, 12 практик, итерация, гейты | `dsh-orchestrator/SKILL.md` |
| Брифовать саб-агента / принять отчёт | `subagent-brief.md` |
| Ретро захода: что сработало, какие грабли | `retro.md` |

Правила скиллов: один скилл = один сценарий, ≤ 80 строк, команды копируются как есть.
Новый скилл — только если сценарий повторяется; добавить строку в таблицу выше.
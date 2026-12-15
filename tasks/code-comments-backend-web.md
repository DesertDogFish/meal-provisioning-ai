# Задача: чистка комментариев - backend: controller + config + security

Status: READY
Created: 2026-12-15
Родитель: tasks/code-comments-epic.md

Политика и общие проверки - в файле эпика.
Срез: backend: controller + config + security. Каталоги: backend/src/main/java/com/provision/controller backend/src/main/java/com/provision/config backend/src/main/java/com/provision/security.
Оценка: C3 · 40 мин.

## Приёмка
- Комментариев внутри методов в срезе не осталось.
- Javadoc/контрактные комментарии сохранены там, где нужны.
- Тесты и гейты среза зелёные до и после; числа строк комментариев до/после - в карточку.

## Файлы среза
файлы: backend/src/main/java/com/provision/controller backend/src/main/java/com/provision/config backend/src/main/java/com/provision/security tasks/code-comments-backend-web.md

## Результат (coder-1ap, 15.12.2026)

Чистка комментариев в срезе controller + config + security: 45 Java-файлов.

Числа (до → после):
- строк комментариев по формуле эпика (`^\s*(//|\*|/\*)`): 765 → 648
- не-Javadoc комментариев (`//` и блочные): 120 → 0
- из них внутри методов: 111 → 0
- Javadoc: 648 → 648 (не тронут)
- файлов затронуто: 16; дифф: 121 удаление, 3 вставки (3 строки кода сняты с хвостовых комментариев), логика не менялась

Гейты:
- ArchitectureBoundariesTest: 12/12 до, 12/12 после (0 нарушений, baseline не рос)
- backend полный набор: 819 тестов, 0 failures, 0 errors, 1 skipped до и после (JWT_SECRET задан; без него набор красный не по коду)
- `mvn -B -o test-compile`: успех (288 main + 148 test файлов)
- стенд :8080: поднят (pid 22400, API отвечает); полигон после проверок: `node scripts/polygon.mjs --reset` → эталон: ДА

Не применимо / не проверял:
- npm run test / lint / typecheck:all / eslint: срез Java-only, фронтенд не менялся
- гейты паритета и интерактив: поведение UI не менялось
- e2e Playwright не запускал: изменения только комментарии

Данные: стенд-БД не менялась (тесты изолированы Testcontainers); походы владельца не трогались.


# Задача: Чистка комментариев: backend service + controller

Status: IN_PROGRESS
Created: 2026-12-16
Родитель: k3474 (EPIC: вычистить комментарии из кода)
Предыдущий срез: k3476 (entity + dto, влит 1db63afb, approve review-45)

## Цель
Продолжить политику k3476 на backend service и controller: удалить номера задач (k-/V-/BL-/KB-/Fix-/CR-), историю, закомментированный код и пересказ; сжать «почему» до 1-3 строк.

## Не трогать
Javadoc и @param публичных API, контрактные инварианты, комментарии к полям и константам, машинные директивы (@formatter, NOSONAR, noinspection, language=).

## Проверки
- git diff -U0: нет изменённых не-комментарных строк (strip-compare по всем файлам среза)
- mvn -B -o test -DforkCount=0 -Dtest=ArchitectureBoundariesTest -DfailIfNoSpecifiedTests=false
- npm run typecheck:all; node scripts/guard.mjs --strict; git diff --check

## Файлы среза
файлы: backend/src/main/java/com/provision/service backend/src/main/java/com/provision/controller tasks/code-comments-backend-service.md

## Результаты (coder-28, 16.12.2026)
- Срез: 103 Java-файлов (service 72, controller 31); изменено 87 файлов, дифф +544/−1123 строки, все изменённые строки — комментарные (0 не-комментарных).
- Строк комментариев (формула эпика `^\s*(//|\*|/\*)^): 2310 → 1731 (−579, −25%).
- Javadoc-блоков: 455 → 455 по сканеру (вхождений `/**` 456 → 456, git grep): ни один блок не удалён; строк Javadoc 2284 → 1709 (сжаты до контракта, у публичного API сохранены @param/@return/@throws).
- Номера задач (k-/KB-/BL-/Fix-/CR-/DS-/AU-): 112 строк → 0.
- Даты/история (dd.MM.yyyy, yyyy-MM-dd): 39 → 0.
- Комментариев внутри тел методов: 0 → 0 (сканер по контексту скобок: класс/метод/lambda; ранние срезы уже вычистили тела).
- Поля/константы и машинные директивы (nosemgrep и т.п.) сохранены.
- Поправка к числу плана: «1182 хвостовых комментария / 639 внутри тел» были посчитаны эвристикой по глубине скобок и включали закрывающие строки блоков `*/`; точный счёт по контексту даёт ~0 хвостовых комментариев кода. Реальная работа среза — Javadoc и история.
- Гейты: ArchitectureBoundariesTest 12/12 (0 нарушений); полный backend-набор 819 тестов, 0 failures, 0 errors, 1 skipped, BUILD SUCCESS (6:53); npm run typecheck:all exit 0; node scripts/guard.mjs --strict exit 0; git diff --check чисто; node scripts/polygon.mjs --reset → эталон: ДА.
- Не применимо / не проверял: UI-паритет, e2e Playwright, интерактив, запись в походы владельца — поведение и данные не менялись.

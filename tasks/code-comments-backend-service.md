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

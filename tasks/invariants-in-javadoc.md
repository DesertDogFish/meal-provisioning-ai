# Задача: вернуть неочевидные инварианты в Javadoc (после чистки k3474)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-16
Источник: ревью k3474 (review-53): при чистке удалено 36 не-Javadoc комментариев уровня поля/метода, у ~30 нет замены Javadoc, код не переименовывался.

## Проблема
Инварианты, объяснявшие «почему», исчезли: обязательный CAST(:search AS string) (PostgreSQL на NULL иначе выводит lower(bytea) и падает 500), @EntityGraph против N+1 и подобные.

## Что сделать
- Найти по истории (git log -p по удалённым комментариям, grep CAST/EntityGraph/N+1) неочевидные инварианты, удалённые без переноса.
- Вернуть их кратким Javadoc (1-3 строки, формат: «почему», без истории и номеров задач) у соответствующего поля/метода.
- Правило в skills/coding-rules.md: неочевидный инвариант из комментария переносится в Javadoc ДО удаления.

## Файлы среза
файлы: backend/src/main/java/com/provision tasks/invariants-in-javadoc.md skills/coding-rules.md

## Проверки
- ArchitectureBoundariesTest 12/12; backend-набор 821/0/0/1; strip-compare: в этом срезе меняются только комментарии.
- grep 'CAST(:search AS string)' и '@EntityGraph' в head: у каждого есть Javadoc-объяснение.

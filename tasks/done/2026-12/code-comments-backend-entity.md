# Задача: чистка комментариев - backend: entity + dto

Status: IN_PROGRESS
Created: 2026-12-15
Родитель: tasks/code-comments-epic.md

Политика и общие проверки - в файле эпика.
Срез: backend: entity + dto. Каталоги: backend/src/main/java/com/provision/entity backend/src/main/java/com/provision/dto.
Оценка: C2 · 20 мин.

## Приёмка
- Комментариев внутри методов в срезе не осталось.
- Javadoc/контрактные комментарии сохранены там, где нужны.
- Тесты и гейты среза зелёные до и после; числа строк комментариев до/после - в карточку.

## Файлы среза
файлы: backend/src/main/java/com/provision/entity backend/src/main/java/com/provision/dto tasks/code-comments-backend-entity.md

## Результаты (coder-17, 16.12.2026)
- Файлы среза: **68** (entity 26, dto 42) из 103; дифф **+172/−650**.
- Строк комментариев (строки, начинающиеся с `//`, `/*`, `* `): **786 → 299** (entity 299→128, dto 487→171), **−487 (−62%)**; блоков 245 → 216.
- Комментариев внутри методов: **0 → 0** (сканер по фигурным скобкам; до среза их уже не было).
- Удалены k-/V-/BL-/KB-/Fix-/CR-номера и история, закомментированный код, пересказ; длинные Javadoc и «почему» сжаты до 1–3 строк. Сохранены Javadoc/@param публичных API, поля/константы и машинные инварианты. У `TripIngredientEditResponse` сняты 3 inline-комментария без изменения кода.
- Проверка диффа: `git diff -U0` — не-комментарных изменённых строк нет (кроме 3 inline-строк, где код совпадает); поведение, аннотации и сигнатуры не менялись.
- Гейты: `mvn -B -o test -DforkCount=0 -Dtest=ArchitectureBoundariesTest -DfailIfNoSpecifiedTests=false` — **до 12/12, после 12/12** (0 failures/errors, BUILD SUCCESS); `npm run typecheck:all` — exit 0; `node scripts/guard.mjs --strict` — exit 0 (31 проверка; было предупреждение «worktree отстал от main на 1 коммит» — чужой долг, не срез).
- Не применимо: UI/паритет/полигон — срез только backend-комментарии, TS-контракт и данные не менялись; полигон не трогал.

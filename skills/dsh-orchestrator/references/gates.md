# Гейты, пул, стенд и диагностика

## guard (`scripts/guard.mjs`)
- `node scripts/guard.mjs` — мягкий: печатает нарушения и команды починки, exit 0.
- `node scripts/guard.mjs --strict` — exit 1 при нарушениях (CI, pre-commit хук).
- Ловит: карточки без файла задачи и файлы без карточки; больше одной карточки In Progress;
  журналы метрик/ретро старше последнего коммита кода; дрейф доски/итераций/инжекта/метрик;
  дубли номеров итераций; устаревшую ревизию инжекта; схему комментариев доски
  (`source` только `human|agent`); гипотезы вне реестра, без наблюдений, букующие, без ротации;
  висящие старты таймера; мусорные файлы доски; задачи со `Status: DONE`, не перенесённые
  в `tasks/done/`; простой воркеров без обоснования в последнем ретро.
- Красный → выполнить `починить:`, а не обойти (`--no-verify` только осознанно).

## spawn-guard (`scripts/spawn-guard.mjs`)
`node scripts/spawn-guard.mjs --agent <имя> --card <id> --brief <файл>`
- карточка есть в доске и в её note есть путь `tasks/<имя>.md`;
- кодер не стартует на карточке в Review без approve-ревью;
- при переполненном Review новый код не стартует (сначала ревью);
- не больше одной In Progress сверх пула (Review не блокирует ревьюера);
- журналы метрик/ретро свежее последнего коммита кода;
- в брифе обязательны блоки `Гипотеза цикла: H…`, `Правила:`, `Проверки:`, `Не коммить`
  и первая строка `сгенерировано brief.mjs…` для `tmp/brief-*.md`.

## Пул (`tmp/coder-pool.json`)
```json
{ "size": 2, "members": ["coder-1", "coder-2"], "reviewer": 1, "approvedBy": "owner",
  "date": "2026-12-12", "worktreePolicy": "all-coders",
  "midSessionChange": { "allowed": true, "requiresApproval": "owner" } }
```
Размер пула = сколько кодеров может работать; ревьюер идёт третьим слотом.
Смена состава посреди сессии — только с разрешения владельца (`approvedBy` + `date`).

## Worktree (`scripts/worktree.mjs`)
`node scripts/worktree.mjs add <имя>` → `../wt-<имя>`, junction `node_modules`, копия `.env`;
`remove <имя>` удаляет дерево и ветку. Каждый кодер работает в своём worktree (пул `all-coders`).

## Стенд (`scripts/stand-lock.mjs`)
`acquire --owner <имя> [--reason e2e] [--timeout 60]` · `release --owner <имя>` · `status`.
TTL 30 минут: упавший агент не держит стенд вечно. Перед гейтами стенд должен быть поднят:
`node scripts/backend.mjs status` (:8080), фронт :5173.

## Review-first (`tmp/worker-settings.json`)
`reviewWipLimit` (по умолчанию 2) и выключатель правила. Если Review переполнен, кодеру
сначала дают ревью. Ревьюер стартует на Review-карточке без approve — approve выдаёт он сам.

## Свежесть журналов
Метрики и ретро должны быть свежее последнего коммита кода (`src backend e2e`); подтверждение —
запись итерации с k-id коммита, а не mtime. Поэтому `iteration-close` пишется до коммита закрытия.

## Диагностика процесса
```bash
node scripts/iterations.mjs        # дубли и разрывы номеров итераций
node scripts/hypotheses.mjs        # что движется, буксует, мёртво
node scripts/metrics-report.mjs    # агрегат по карточке и куда бить циклу
node scripts/drift.mjs             # все расхождения источников правды
node scripts/feedback-verify.mjs   # советы агентов, уже исправленные в коде
node scripts/tools-map.mjs --check # каждый скрипт описан в AGENTS.md
node scripts/dashboard.mjs --write # пересобрать docs/dashboard.md
```

## Данные
- Писать в походах можно только в полигон 37 «AGENT TEST»; походы владельца 1 и 2 — чтение.
- После проверок: `node scripts/polygon.mjs --reset` → эталон (0 чеков, 0 отметок, 1 приём).

## Чтение вывода: хвосты, а не полотно (владелец 13.12.2026)

- Сначала `tail`/`grep` по выводу, а не полный лог:
  `git log -3 --oneline`, `mvn … | grep -E "Tests run:|BUILD" | tail -3`, `node scripts/guard.mjs | head -10`.
- Большие отчёты (mvn, eslint json, диффы) оставляй в файле и бери оттуда только цифры и номера строк.
- В контекст оркестратора попадает только сводка; полотно читает сабагент или оно лежит в `tmp/`.
- Исключение: когда нужна причинно-следственная связь (разбор падения) - читай нужный фрагмент целиком, а не хвост.

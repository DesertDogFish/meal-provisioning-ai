---
name: mock-port
description: Use when porting a design-lab mock to the app or reviewing such a port — routes to port-mock/port-review skills, mock-digest and full-tree parity scorecard.
whenToUse: The card is about porting a screen from provisions/design-lab or reviewing an existing port ("перенос макета", "ревью переноса", "паритет").
---

# mock-port — перенос и ревью экрана макета

Тонкая обёртка-маршрутизатор. Канон команд и чек-листов — в скиллах по роли.

## Кто ты

- **Кодер:** `../port-mock.md` + `../design-parity.md` (бриф добавляет их по метке
  `mock-port`/тексту карточки).
- **Ревьюер:** `../port-review.md`; работает в read-only снимке, **не кодит**. Бриф:
  `--role reviewer` или имя агента `reviewer-*`.

## Обязательные правила (обе роли)

- Сначала по-настоящему добраться до экрана (URL = маршрут, маркер, не `/login`, не
  `.page-loader`) — потом мерки/скрины; иначе «открыт не тот экран» (exit 2).
- Не спамить логином: один вход на прогон, переиспользовать сессию/`storageState`; при
  429/бане — `Retry-After`/пауза/стоп; пароль не выводить.
- Отсутствующий элемент макета = FAIL (не шум); шум данных — только явным списком.
- Решение — по числам scorecard и сценариям, а не «выглядит похоже».

## Команды

- `node scripts/mock-digest.mjs --screen <slug> [--stage <стадия>] [--theme light|dark] [--shots] [--json]`
- `node scripts/parity/full-diff.mjs --screen <slug> --full-tree --shots [--json]`
- `node scripts/parity/full-diff.mjs --screen <slug>` — старый map-гейт (0/0/0)
- `node scripts/brief.mjs --card <id> --agent reviewer-1 --role reviewer`

## Порядок оркестратору

1. Карточка про перенос/ревью экрана → бриф по метке/тексту сам выдаёт скиллы роли.
2. Кодер: `mock-digest` → перенос → `--full-tree` scorecard → §5 интерактив → отчёт.
3. Ревьюер: read-only снимок → сам повторяет digest/scorecard → вердикт в
   `tasks/reviews.jsonl`; дефекты — карточками, без правок кода.
4. DoD — `../port-mock.md` §6, приёмка — `../port-review.md`.

## Ссылки

- `../port-mock.md` — памятка переноса (k4008)
- `../port-review.md` — ревью переноса
- `../design-parity.md` — паритет и гейт

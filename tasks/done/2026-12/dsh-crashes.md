# СРОЧНО: почему падает DSH

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: владелец 13.12.2026: «сделай карточку супер срочную разобраться почему падает DSH».

## Что нужно
Найти причину падений DSH (DeepSeek Harness) и дать отчёт с числами и фиксом/план.

## Шаги
- [x] 1. Собрать логи: каталоги DSH (установка `D:\Programs\DeepSeek Harness`, пользовательские данные `~/.dsh`, `%APPDATA%\DeepSeek Harness`), файлы log/crash/report, время и текст ошибок.
- [x] 2. Классифицировать: падение процесса, падение воркера PTC, OOM, ошибка провайдера модели, ошибка плагина.
- [x] 3. Посчитать частоту по классам за сессию/день.
- [x] 4. Найти корреляцию: размер программы, число вызовов, конкретный инструмент/плагин.
- [x] 5. Итог: причина (или топ-3 с вероятностями) + фикс или обходной путь.

## Известные факты этой сессии
- Сабагенты несколько раз обрывались без закрывающего сообщения (провайдер), ретраились успешно.
- `ops_remove`/`ops_move` отдают ACCESS_DENIED (k1848) - это не падение, но известный дефект окружения.

## Собрано из логов (13.12)
- Логи: `~/.dsh/logs/ds-harness-remote/desktop.log`, `~/.dsh/logs/vision-router/vision-router.log`, `~/.dsh/.xdpool/startup.log`, `composer-quill.log`, `profile-bridge/last-run.log`.
- В логах **нет** crash/fatal/panic/uncaught (grep = 0 по каждому).
- Повторяется: `server control connection failed {"code":"CONNECTION_FAILED","retryable":true}` и следом `connection online` - то есть обрыв связи с удалённым сервером (dsh.r2049.cn), а не падение процесса.
- WARN при старте: отсутствуют внешние бинарники Codex, Pi, Claude, Antigravity (CODEX/PI/CLAUDE/ANTIGRAVITY_BINARY_UNAVAILABLE) - это не падение DSH, просто недоступные интеграции.
- Сабагенты в этой сессии несколько раз обрывались без закрывающего сообщения (провайдер модели), ретраи проходили.

## Нужно уточнение
Что именно «падает»: приложение закрывается целиком / экран зависает / «соединение потеряно» / падает поток ответа / обрываются сабагенты? От этого зависит, в каком слое искать.

## Заметки
- Карточка: k2227

## План анализа (coder-4, 13.12)

- [x] Инвентаризация: `~/.dsh/logs/**`, `%APPDATA%/@deepseek-ai/dsh-desktop/**`, `~/.dsh/.xdpool/**`, `~/.dsh/engram/**`, `~/.dsh/sessions/**`.
- [x] Классы и числа: OOM / connection / provider / plugin / uncaught за сегодня и 7 дней.
- [x] Корреляции: объём сессий и контекста, число сабагентов, engram-очередь, инструменты.
- [x] Live-замер памяти host/renderer и лимита heap.
- [ ] Итог: топ-3 причины с вероятностями, фикс/обход, что не проверено.

## Результаты
- 13.12: причина падений host-процесса DSH - **JavaScript heap out of memory** (exit 134, SIGABRT).
  Лог: Mark-Compact last resort 2884.2 -> 2883.9 MB, `FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed`.
- Факторы: гигантская сессия в памяти; engram-очередь (нет адаптера для `our-free-model`, 429 на `subq-savant-1.4`, 403 AUTH, множество ABORTED).
- Облегчение: перезапуск DSH; `--max-old-space-size=8192` если настраивается; починить адаптер engram и не запускать извлечение на лимитированной модели; работать сегментами сессий.

## Отчёт coder-4 (13.12, k2227): почему падает DSH

Worktree: `D:/Study/Code/wt-coder-4`. Замеры 13.12.2026, время UTC (MSK = UTC+3), если не оговорено иное.

### 0. Коротко

- Падает не сеть и не плагины, а **память процессов DSH**. Host-процесс за 1 ч 45 мин работы вырос до **~3.0 ГБ private** (1.7 ГБ working set), renderer - до **1.7 ГБ** и растёт **~+14 МБ/мин**.
- Ранее записанный OOM (Mark-Compact last resort **2884 МБ**, exit 134 SIGABRT) по величине совпадает с текущим потреблением host: он уже вплотную к тому же состоянию.
- За 10 дней host стартовал **30** раз, чисто остановился **17** → **13 аварийных завершений** (proxy: старт без `host runtime stopped`). За 7 дней: 18 стартов / 6 остановок → **12**; сегодня: 8 / 1 → **7**.
- В логах DSH **нет ни одной строки** OOM/uncaught: OOM-трейс был только на экране. Это надо чинить в первую очередь - без лога причина не доказуема (см. §5).

### 1. Что собрано

| источник | размер / состояние |
|---|---|
| `~/.dsh/logs/ds-harness-remote/desktop.log` | 1.10 МБ, 03.12-13.12 14:45 MSK (последняя строка `host runtime stopped`) |
| `~/.dsh/logs/vision-router/vision-router.log` | 15 КБ, только INFO, 0 error/warn |
| `~/.dsh/.xdpool/startup.log` | 856 Б, 02.12; `free lane ready rows=9 live=true` |
| `%APPDATA%/@deepseek-ai/dsh-desktop/logs/` | **пусто** |
| `%APPDATA%/@deepseek-ai/dsh-desktop/plugin-operations/operations.jsonl` | 12 операций, все settled/applied |
| `~/.dsh/engram/*.db` | user.db 179.5 МБ, jobs.db 745 КБ, project db 19.9 МБ |
| `~/.dsh/sessions/**/session.v4.jsonl.zstd` | 237 сессий, 295.5 МБ сжатых / **987.4 МБ распакованных** |
| Windows Event Log + WER | записей о падении DSH/node **нет**; crash-дампов нет |

Свежий host (старт 13.12 15:05 MSK, PID 23092) в `desktop.log` уже не пишет - файл кончился на 14:45. Поэтому счётчики ниже - по 03.12-13.12, плюс live-замеры процессов сегодня.

### 2. Числа по классам

| класс | сегодня (13.12) | 7 дней (07-13.12) | всего за 10 дней | источник |
|---|---|---|---|---|
| **OOM** | **1** записанный инцидент (Mark-Compact 2884 МБ; подтвердить нечем), в логах **0** строк | - | - | запись лида; `desktop.log` |
| **connection** (сбои / восстановления) | 21 / 8 | 68 / 41 | 96 / 69 | `desktop.log` |
| **provider** (engram jobs с ошибкой) | 19 из 442 | 35 из 1706 | 64 из 1851 | `engram/jobs.db` |
| **plugin** (падения) | 0 | 0 | 0 | `operations.jsonl`, `vision-router.log` |
| **uncaught / panic / fatal** | 0 | 0 | 0 | `desktop.log`, логи сессий |

Детали:

- **OOM.** Единственное доказательство - запись в этом файле: `Mark-Compact last resort 2884.2 -> 2883.9 MB`, `FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed`, exit 134 (SIGABRT). Ни в одном файле лога этих строк нет; Windows Event Log и WER о падении DSH/node молчат → crash-dump отсутствует.
- **Connection.** 96 сбоев server-control соединения: 95 `CONNECTION_FAILED` retryable + 1 `ACCOUNT_AUTH_REQUIRED` (не retryable). Причины: `network_error` 39, `timeout` 20, без причины 36. Сверху: `SECURE_CHANNEL_FAILED` 16 (3 за 7 дней), `relay data attach failed` 17 (4), `peer message handling failed` 40, `peer send failed` 17, `connection rejected by account authorization` 24, `server control heartbeat timeout` 2. Это обрывы транспорта, они ретраятся и восстанавливаются (`connection online`) - это не падение процесса. Они, скорее всего, следствие перезапусков host, а не причина.
- **Provider.** engram-jobs с ошибкой: `the pinned endpoint returned no content` 20, `403 status code (no body)` 13, `429: input tokens per minute limit exceeded for subq-savant-1.4` 7+1, aborted-варианты 13, OpenRouter fetch failed 5, OpenRouter 429 3, нет ключа 1, timeout 1; 2 job'а умерли (`dead`): «pinned endpoint returned no content» и «Request was aborted». 1052 из 1851 job'ов шли на `subq-savant-1.4` (лимит 5 млн input-токенов/мин), 488 - на `opencode-go/deepseek-v4.1-flash`, 297 - на `cheapest-pin`, 8 - `openrouter`, 4 - `our-free-model`.
- **Plugin.** 12 операций плагинов - все applied; vision-router - 0 ошибок; composer-quill (3 упоминания error, 03.12) и profile-bridge (1, 03.12) - старые записи, не сегодняшние.
- **Uncaught.** В логах сессий совпадения `uncaught` - это текст в tool-result, а не реальные исключения процесса; реальных 0.

### 3. Корреляции (числа)

**Объём сессий ↔ аварии.** 987.4 МБ распакованных событий на 237 сессий. За последние 7 дней - **738.6 МБ (75%)**; сабагентов за 7 дней 141 из 184 (**77%**); аварийных завершений 12 из 13. То есть аварии идут там же, где объём работы.

| день | сессий | из них сабагентов | распаковано, МБ | событий | host старт/стоп |
|---|---|---|---|---|---|
| 10.12 | 57 | 56 | 123.7 | 44 484 | 1 / 1 |
| 11.12 | 77 | 68 | 217.9 | 85 527 | 4 / 3 |
| 12.12 | 8 | 7 | 207.9 | 52 404 | 3 / 1 |
| 13.12 | 16 | 4 | 12.2 | 4 669 | 8 / 1 |

12.12: всего 8 сессий, но 207.9 МБ - это длинные сессии, а не много коротких.

**Размер контекста.** Конфиг: `contextWindow 1048576`, `maxTokens 384000` у cheapest-pin, компакция `thresholdRatio 0.7` + headroom 64k → **компакция только около 720k токенов**. По сессиям: max inputTokens **603 583**, 30 сессий > 300k totalTokens, 91 > 200k, 181 > 100k (медиана 178k). Одна такая сессия в памяти - это сотни МБ JS-объектов.

**Что загружено в текущий host.** С момента старта host (15:05) изменялись **12 сессий на 230.5 МБ распакованных**, из них 4 крупных: 70.1, 67.7, 51.8 и 26.8 МБ. Это и есть кандидат в «чем занята память».

**Engram.** 1851 job, 442 сегодня; op_log 11 080 операций (1451 сегодня, 2923 - 12.12, 2710 - 11.12), ingest-request 7296. user.db 179.5 МБ, из них `op_log.detail` 71.1 МБ, injection-пакеты 15.5 МБ, embeddings 0.6 МБ; WAL 4 МБ. Конфиг: `ingest: eager`, `reflect: auto` - всё это работает внутри host-процесса.

**Инструменты.** Больше всего событий у PTC/run_code: `ptc-dispatch` 43 366 событий (150.9 МБ), `tool/result` 39 247 (122.5 МБ), `tool/call` 38 751 (46.1 МБ). Вызовов по инструментам: `run_code` 17 951 (27.9 МБ аргументов), `pwsh` 8 010, `ops_bash` 3 231, `edit` 2 826, `read` 2 758, `write` 1 204, `subagent` 83. Крупнейших результатов >100 КБ - 18 (max 168 КБ). PTC-процессы запускаются с `--max-old-space-size=512` (отдельные процессы, не host).

**Live-замеры памяти (сегодня):**

| время UTC | host PID 23092 WS / private | renderer PID 21704 WS / private |
|---|---|---|
| 13:48:54 | 1792.9 / 2993.6 МБ | 1629 / 1633 МБ |
| 13:50:14 | 1778.3 / 2975.6 МБ | 1678 / 1682.5 МБ |
| 13:53:25 | 1724.8 / 3022.5 МБ | 1772.6 / 1788.6 МБ |
| 13:56:31 | 1706.4 / 3001.4 МБ | 1724.3 / 1738.2 МБ |

Host держится около **3 ГБ private** (GC-пила), renderer вырос на **~105 МБ за 7.6 мин (~+14 МБ/мин)**. Heap limit того же бинарника в node-режиме измерен: **4192 МБ** (ОС 31.1 ГБ RAM).

### 4. Топ-3 причины (с вероятностями)

1. **~65%: неограниченный рост памяти host-процесса на долгой сессии (история сессий/агентов в памяти).** Доказательства: host 3.0 ГБ private через 1 ч 45 мин; OOM-трейс 2884 МБ той же величины; 12 сессий на 230.5 МБ распакованных данных загружены за это время; 720k-порог компакции и сессия с 603k input-токенов; 184 сабагента за 10 дней. Host не выгружает закрытые сессии и держит всё message-историей в JS-объектах.
2. **~20%: engram-плагин внутри host.** Доказательства: 442 job'а и 1451 операция сегодня, eager-ingest + auto-reflect, 179.5 МБ user.db (71 МБ - detail'ы op_log), 429/403/aborted в 19 job'ах сегодня; всё это живёт в том же процессе и не имеет backpressure при 429.
3. **~15%: крупные tool-результаты / PTC-диспатчи.** Доказательства: 43 366 ptc-dispatch (150.9 МБ), 122.5 МБ tool/result, 17 951 вызов run_code; каждый результат остаётся в истории сессии. PTC-подпроцессы ограничены 512 МБ и падают отдельно, но их вывод копится в host.

Отдельно: connection-обрывы (96) - это симптом перезапусков и сети, не причина падений; provider-ошибки engram - усилитель причины №2, а не самостоятельный краш.

### 5. Фикс / обходной путь

**В этом проекте (можно сделать сейчас):**

1. Сегментировать сессии: держать в работе сессии до ~200k токенов, длинные задачи - новыми сессиями; закрывать тяжёлые вкладки. Сейчас в конфиге компакция только на ~720k.
2. Снизить `contextWindow`/`thresholdRatio` в профиле (например, 0.5 и/или меньший contextWindow под реальную задачу) - компакция раньше = меньше памяти на сессию.
3. Не запускать больше сабагентов, чем пул (2 кодера + 1 ревьюер); `subagent_fork` на больших сессиях копирует весь контекст.
4. Engram: перевести `ingest` на lazy и/или отключить `reflect: auto` на время тяжёлых прогонов; починить 403/429 (ключ/лимит subq или маршрут на провайдера с ёмкостью); не гонять извлечение на модели с лимитом 5M input-токенов/мин.
5. Перед длинным прогоном перезапускать DSH и проверять память: при host private > 2.5 ГБ - перезапуск. Перезапуск - единственный проверенный обход (он же «облегчение» в §Результаты).

**В DSH (upstream):**

1. Логировать OOM: `--heapsnapshot-near-heap-limit`, crash-лог с heap-статистикой и exit-кодом; сейчас OOM не оставляет следа.
2. Разобраться с удержанием сессий: выгружать закрытые сессии, ограничить историю в памяти, профилировать heap.
3. Renderer: 1.7 ГБ и +14 МБ/мин на UI - виртуализировать длинные conversation-view.
4. Host запускается без `--max-old-space-size` (default 4192 МБ): поднять лимит можно, но это отложит OOM, а не вылечит.
5. Backpressure для engram-jobs при 429 и таймауты/лимиты на ingest.

### 6. Что не проверено

- OOM не воспроизведён управляемо; нет heap snapshot и разбивки памяти по подсистемам (сессии / engram / плагины).
- Неизвестно, какой именно процесс дал OOM-трейс (host или renderer): оба сегодня 1.7-3.0 ГБ. Запись лида говорит «host», но лога с exit-кодом нет.
- Строка `Mark-Compact 2884 МБ` взята из записи в этом файле; в файлах логов её нет - подтвердить нечем.
- Рост памяти измерен только за ~8 минут (GC-пила), долгий тренд не снят.
- Счётчик «аварийных завершений» - proxy (старт без `host runtime stopped`); убийство процесса руками выглядит так же.
- `desktop.log` не пишется с 14:45 (обновление DSH в 15:04) - поведение текущего host по логам не видно.
- Provider-ошибки в логах сессий посчитаны грубым grep по тексту (могут быть цитаты из tool-result), поэтому в таблицу они не вынесены.

### 7. Что улучшить в процессе

- Каждый инцидент падения должен оставлять артефакт: exit-код, heap-статистика, snapshot. Иначе «разбор» = догадки.
- Вести memory-метрику (host/renderer private MB) в `tasks/metrics-log.md` по итерациям - тогда рост видно до падения.
- Engram-jobs должны иметь отчёт по 429/403 на карточке, а не только `last_error` в sqlite.
- При старте тяжёлой работы - фиксировать в карточке: сколько сессий и МБ загружено, сколько сабагентов запущено.

### Команды анализа

```bash
# классы и частоты в desktop.log
awk '{d=substr($1,1,10)} /host identity ready/{s[d]++} /host runtime stopped/{e[d]++} /server control connection failed/{f[d]++} /server control connection online/{o[d]++} END{for(k in s) print k,s[k],e[k]+0,f[k]+0,o[k]+0}' ~/.dsh/logs/ds-harness-remote/desktop.log | sort
grep -c 'server control connection failed' ~/.dsh/logs/ds-harness-remote/desktop.log
grep '^2026-12-13' ~/.dsh/logs/ds-harness-remote/desktop.log | grep -c 'server control connection failed'

# engram: ошибки job'ов и объём
python - <<'PY'
import sqlite3, os
c=sqlite3.connect('file:'+os.path.expanduser('~/.dsh/engram/jobs.db')+'?mode=ro', uri=True)
for r in c.execute('select last_error,count(*) from jobs group by last_error order by 2 desc'): print(r)
PY

# объём сессий: zstd-фреймы распаковываются по одному (Node zlib), полный скрипт - /d/tmp/dsh-analysis/session_days.mjs
node /d/tmp/dsh-analysis/session_days.mjs ~/.dsh/sessions

# лимит heap бинарника DSH в node-режиме
ELECTRON_RUN_AS_NODE=1 "D:/Programs/DeepSeek Harness/DeepSeek Harness.exe" -e "console.log(require('v8').getHeapStatistics().heap_size_limit/1048576)"

# память живых процессов
powershell -NoProfile -Command 'Get-Process -Id 23092,21704 | Select-Object Id,WorkingSet64,PrivateMemorySize64'
```


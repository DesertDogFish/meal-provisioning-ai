// Таймер агента: замеряет этапы итерации по-настоящему, а не «на глаз».
//
//   node scripts/agent-timer.mjs start --card k1693 --role coder --agent coder-manual
//   node scripts/agent-timer.mjs finish --agent coder-manual
//   node scripts/agent-timer.mjs report [--last N]
//
// Что получается в замере:
//   start_lag   — от брифа до первой правки (разгон: чтение задачи, макета, окружения)
//   work        — от первой правки до отчёта (собственно работа)
//   review_wait — от отчёта до вердикта ревьюера (очередь + ревью)
//   total       — от старта до вердикта
//
// Данные: tasks/metrics-raw.jsonl (append-only, git-версионируется), сводка — tasks/metrics-log.md.

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const RAW = path.join(process.cwd(), 'tasks', 'metrics-raw.jsonl');
const args = process.argv.slice(2);
const cmd = args[0];
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : '';
};

const now = () => new Date();
const minutes = (a, b) => Math.round(((b - a) / 60000) * 10) / 10;

function append(rec) {
  fs.appendFileSync(RAW, JSON.stringify(rec) + '\n');
}

function readAll() {
  if (!fs.existsSync(RAW)) return [];
  return fs
    .readFileSync(RAW, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Время первой правки после старта — по mtime изменённых файлов в рабочем дереве. */
function firstEditAfter(sinceIso) {
  const since = new Date(sinceIso).getTime();
  let status = '';
  try {
    status = execSync('git status --porcelain=v1', { encoding: 'utf8' });
  } catch {
    return null;
  }
  const files = status
    .split('\n')
    .filter(Boolean)
    .map((l) => l.slice(3).trim())
    .filter((f) => f && fs.existsSync(f));
  let best = null;
  for (const f of files) {
    const st = fs.statSync(f);
    const m = st.mtimeMs;
    if (m >= since && (best === null || m < best)) best = m;
  }
  return best;
}

if (cmd === 'start') {
  const rec = {
    kind: 'start',
    ts: now().toISOString(),
    card: get('card'),
    role: get('role') || 'coder',
    agent: get('agent') || '',
    note: get('note') || '',
  };
  if (!rec.card) {
    console.error('нужно --card');
    process.exit(2);
  }
  append(rec);
  console.log(`старт: ${rec.role} ${rec.agent || ''} на ${rec.card} в ${rec.ts}`);
} else if (cmd === 'finish') {
  const all = readAll();
  const agent = get('agent');
  const started = [...all].reverse().find((r) => r.kind === 'start' && (!agent || r.agent === agent));
  if (!started) {
    console.error('не найден старт (--agent?)');
    process.exit(2);
  }
  const first = firstEditAfter(started.ts);
  const end = now();
  const rec = {
    kind: 'finish',
    ts: end.toISOString(),
    card: started.card,
    role: started.role,
    agent: started.agent,
    start_lag_min: first ? minutes(new Date(started.ts), new Date(first)) : null,
    work_min: first ? minutes(new Date(first), end) : null,
    total_min: minutes(new Date(started.ts), end),
    outcome: get('outcome') || '',
  };
  append(rec);
  console.log(
    `${rec.card} ${rec.role} ${rec.agent || ''}: разгон ${rec.start_lag_min ?? '~'} мин, работа ${rec.work_min ?? '~'} мин, всего ${rec.total_min} мин${rec.outcome ? ' — ' + rec.outcome : ''}`,
  );
} else if (cmd === 'report') {
  const all = readAll();
  const rows = all.filter((r) => r.kind === 'finish');
  const lastN = Number(get('last') || 20);
  const shown = rows.slice(-lastN);
  if (!shown.length) {
    console.log('замеров пока нет');
    process.exit(0);
  }
  const med = (xs) => {
    const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 10) / 10;
  };
  const byRole = {};
  for (const r of shown) (byRole[r.role] ||= []).push(r);
  for (const [role, list] of Object.entries(byRole)) {
    console.log(
      `${role}: n=${list.length} · разгон медиана ${med(list.map((r) => r.start_lag_min))} · работа медиана ${med(list.map((r) => r.work_min))} · всего медиана ${med(list.map((r) => r.total_min))}`,
    );
  }
  const round1 = shown.filter((r) => r.outcome === 'PASS' && r.role === 'coder');
  console.log(`карточек с PASS: ${round1.length}`);
  console.log('\nпоследние замеры:');
  for (const r of shown.slice(-10)) {
    console.log(
      `  ${r.card} ${r.role}: разгон ${r.start_lag_min ?? '~'} · работа ${r.work_min ?? '~'} · всего ${r.total_min}${r.outcome ? ' · ' + r.outcome : ''}`,
    );
  }
} else {
  console.log('использование: start|finish|report');
}

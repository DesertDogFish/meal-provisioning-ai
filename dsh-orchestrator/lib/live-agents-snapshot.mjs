/**
 * k5890: снимок живых субагентов сессии DSH для синхронного guard/drift.
 *
 * Guard CLI запускается отдельным процессом и не имеет доступа к ctx.subagents/ctx.agents:
 * плагин периодически пишет имена субагентов со статусом running в .dsh/agents-live.json
 * (главный checkout), а drift читает свежий снимок как признак live. Устаревший/битый
 * снимок не доказывает живость - для таких агентов остаётся порог по давности metrics-raw.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Файл снимка относительно корня проекта (главного checkout, .dsh/ в .gitignore). */
export const LIVE_AGENTS_FILE = path.join('.dsh', 'agents-live.json');

/** Снимок старше этого окна не считается доказательством живости. */
export const LIVE_AGENTS_MAX_AGE_MIN = 5;

/** Абсолютный путь снимка для корня проекта. */
export function liveAgentsSnapshotPath(root = process.cwd()) {
  return path.resolve(root, LIVE_AGENTS_FILE);
}

/**
 * Записать текущий список живых субагентов сессии.
 * rows - результат session-agents.list: {name, status, ...}; сохраняем только имена и статус.
 */
export function writeLiveAgentsSnapshot({ root = process.cwd(), rows = [], now = Date.now() } = {}) {
  const agents = (Array.isArray(rows) ? rows : [])
    .filter((row) => typeof row?.name === 'string' && row.name.trim())
    .map((row) => ({ name: row.name, status: row.status === 'running' ? 'running' : 'inactive' }));
  const file = liveAgentsSnapshotPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = JSON.stringify({ at: new Date(now).toISOString(), agents }) + '\n';
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, file);
  } catch {
    try { fs.rmSync(tmp, { force: true }); } catch { /* нечего убирать */ }
    fs.writeFileSync(file, payload, 'utf8');
  }
  return { file, count: agents.length };
}

/**
 * Имена живых (running) субагентов из свежего снимка.
 * Нет файла, битый JSON, устаревший снимок или ошибка чтения - пустое множество:
 * живость не доказана, решает порог по давности.
 */
export function readLiveAgentsSnapshot({ root = process.cwd(), now = Date.now(), maxAgeMin = LIVE_AGENTS_MAX_AGE_MIN } = {}) {
  try {
    const data = JSON.parse(fs.readFileSync(liveAgentsSnapshotPath(root), 'utf8'));
    const at = Date.parse(data?.at ?? '');
    if (!Number.isFinite(at) || now - at > maxAgeMin * 60000) return new Set();
    const names = new Set();
    for (const row of Array.isArray(data?.agents) ? data.agents : []) {
      if (row?.status === 'running' && typeof row.name === 'string' && row.name.trim()) names.add(row.name);
    }
    return names;
  } catch {
    return new Set();
  }
}
/**
 * k5931: убрать имена из снимка живых субагентов при перехвате (handover).
 * Старый агент больше не живой владелец worktree: guard/drift не должен считать
 * его живым стартом до следующего обновления снимка тиком. Нет файла - ничего.
 */
export function dropLiveAgentsSnapshot({ root = process.cwd(), names = [], now = Date.now() } = {}) {
  const drop = new Set((Array.isArray(names) ? names : []).filter((name) => typeof name === 'string' && name.trim()));
  if (!drop.size) return { file: liveAgentsSnapshotPath(root), dropped: 0 };
  const file = liveAgentsSnapshotPath(root);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { file, dropped: 0 };
  }
  const agents = (Array.isArray(data?.agents) ? data.agents : []).filter((row) => !drop.has(row?.name));
  const dropped = (Array.isArray(data?.agents) ? data.agents.length : 0) - agents.length;
  if (!dropped) return { file, dropped: 0 };
  const payload = JSON.stringify({ at: new Date(now).toISOString(), agents }) + '\n';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, file);
  } catch {
    try { fs.writeFileSync(file, payload, 'utf8'); } catch { /* снимок не критичен */ }
  }
  return { file, dropped };
}

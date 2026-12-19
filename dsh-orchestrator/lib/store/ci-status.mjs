// Статус CI по ветке (k5843): runtime-состояние процесса в store, а не эфемерный tmp-файл.
// Один статус на ветку (branch - PK); jobs хранятся JSON-массивом строкой, время - ISO-8601 UTC.
import fs from 'node:fs';

import { nowIso, openDatabase, resolveDbPath } from './db.mjs';

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const toStatus = (row) => (row
  ? {
    branch: row.branch,
    sha: row.sha,
    red: Boolean(row.red),
    conclusion: row.conclusion,
    jobs: JSON.parse(row.jobs_json),
    runUrl: row.run_url,
    at: row.checked_at,
  }
  : null);

export function createCiStatusRepository(db) {
  const getStmt = db.prepare('SELECT * FROM ci_status WHERE branch = ?');
  const upsertStmt = db.prepare(`INSERT INTO ci_status (branch, sha, red, conclusion, jobs_json, run_url, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(branch) DO UPDATE SET
      sha = excluded.sha,
      red = excluded.red,
      conclusion = excluded.conclusion,
      jobs_json = excluded.jobs_json,
      run_url = excluded.run_url,
      checked_at = excluded.checked_at`);

  return {
    get: (branch) => toStatus(getStmt.get(requireText(branch, 'ci_status.branch'))),
    /** Записать статус ветки: повтор по той же ветке заменяет прежний, история не копится. */
    save({ branch, sha = '', red = false, conclusion = '', jobs = [], runUrl = '', at = nowIso() } = {}) {
      requireText(branch, 'ci_status.branch');
      requireText(at, 'ci_status.at');
      if (!Array.isArray(jobs)) throw new TypeError('ci_status.jobs: массив строк обязателен');
      const jobsJson = JSON.stringify(jobs.map(String));
      upsertStmt.run(branch, String(sha ?? ''), red ? 1 : 0, String(conclusion ?? ''), jobsJson, String(runUrl ?? ''), at);
      return toStatus(getStmt.get(branch));
    },
  };
}

/**
 * Статус ветки из store главного checkout: из worktree читается та же БД
 * (resolveDbPath), поэтому два процесса видят один статус. Нет БД или строки - null:
 * отсутствие статуса даёт мягкий гейт, как раньше отсутствие tmp-файла.
 */
export function readCiStatus({ branch, storeFile, root } = {}) {
  requireText(branch, 'ci_status.branch');
  const file = resolveDbPath({ file: storeFile, root });
  if (!fs.existsSync(file)) return null;
  let db;
  try {
    db = openDatabase({ file });
    return createCiStatusRepository(db).get(branch);
  } catch (error) {
    // Мягкий гейт: сбой чтения статуса не блокирует работу, но и не молчит.
    console.error('ci-status: store не прочитан (' + file + '): ' + (error?.message ?? error));
    return null;
  } finally {
    db?.close();
  }
}

/** Записать статус в store главного checkout; каталог .dsh создаётся при необходимости. */
export function writeCiStatus(status, { storeFile, root } = {}) {
  const db = openDatabase({ file: resolveDbPath({ file: storeFile, root }) });
  try {
    return createCiStatusRepository(db).save(status);
  } finally {
    db.close();
  }
}

/**
 * k4328: машинный гейт «approve только с полным прогоном тестов затронутой стороны».
 *
 * Модуль владеет ФОРМАТОМ и ПРАВИЛАМИ, а не запуском:
 *   - sidesForPaths: пути коммита → затронутые стороны (src → frontend, backend → backend);
 *   - parseVitestSummary / parseMavenSummary: вывод прогона → числа;
 *   - evidenceProblems: строгая проверка evidence-файла раннера против карточки и коммита;
 *   - sameCommit: префикс sha (ревью и evidence могут называть один коммит по-разному);
 *   - changedFilesOf: файлы коммита из git - одна точка правды для раннера и review-record.
 * Сам прогон в writable worktree - scripts/review-tests.mjs.
 */
import { execFileSync } from 'node:child_process';

export const SIDES = ['frontend', 'backend'];
export const EVIDENCE_VERSION = 1;
/** Строгая схема evidence: лишние поля - отказ, а не «на всякий случай примем». */
export const EVIDENCE_KEYS = ['version', 'card', 'commit', 'at', 'source', 'sides', 'runs', 'ok'];
export const RUN_KEYS = ['side', 'command', 'exitCode', 'timedOut', 'durationSec', 'testFiles', 'tests', 'passed', 'failed', 'skipped'];

const isInt = (n) => Number.isInteger(n) && n >= 0;

/** Затронутые стороны по путям коммита: src/** - frontend, backend/** - backend. */
export function sidesForPaths(paths = []) {
  const hit = new Set();
  for (const raw of paths ?? []) {
    const p = String(raw).replace(/\\/g, '/').replace(/^\.\//, '');
    if (p.startsWith('src/')) hit.add('frontend');
    else if (p.startsWith('backend/')) hit.add('backend');
  }
  return SIDES.filter((s) => hit.has(s));
}

/** Префикс sha: полный и короткий sha одного коммита считаются равными (от 7 символов). */
export function sameCommit(a, b) {
  const x = String(a ?? '').toLowerCase();
  const y = String(b ?? '').toLowerCase();
  if (!x || !y) return false;
  return x === y || (x.length >= 7 && y.startsWith(x)) || (y.length >= 7 && x.startsWith(y));
}

/** Файлы коммита из git; null - коммит не читается (вызывающий решает, это не «пусто»). */
export function changedFilesOf(commit, { from = process.cwd() } = {}) {
  if (!commit) return null;
  const git = (args) => execFileSync('git', args, { cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let sha;
  try {
    sha = git(['rev-parse', '--verify', String(commit) + '^{commit}']);
  } catch {
    return null;
  }
  const listed = (text) => String(text ?? '').split(/\r?\n/).filter(Boolean);
  try {
    const out = git(['diff-tree', '--no-commit-id', '--name-only', '-r', '--root', sha]);
    if (out) return listed(out);
    // merge-коммит: diff-tree без -m пуст - сравниваем с первым родителем
    return listed(git(['diff', '--name-only', sha + '^1', sha]));
  } catch {
    return [];
  }
}

function countParts(segment) {
  const out = {};
  for (const m of String(segment).matchAll(/(\d+)\s+(passed|failed|skipped|todo|pending)/g)) {
    out[m[2]] = (out[m[2]] ?? 0) + Number(m[1]);
  }
  return out;
}
const totalOf = (parts) => Object.values(parts).reduce((a, b) => a + b, 0);

/** Итоговая строка vitest → { testFiles, tests, passed, failed, skipped }; null - строки нет. */
export function parseVitestSummary(output = '') {
  const text = String(output ?? '');
  const testsLine = text.match(/^\s*Tests\s+(.+)$/m);
  if (!testsLine) return null;
  const tests = countParts(testsLine[1]);
  const filesLine = text.match(/^\s*Test Files\s+(.+)$/m);
  const files = filesLine ? countParts(filesLine[1]) : {};
  return {
    testFiles: filesLine ? totalOf(files) : null,
    tests: totalOf(tests),
    passed: tests.passed ?? 0,
    failed: tests.failed ?? 0,
    skipped: (tests.skipped ?? 0) + (tests.todo ?? 0) + (tests.pending ?? 0),
  };
}

/** Последняя сводка surefire «Tests run: N, Failures: F, Errors: E, Skipped: S» (она итоговая). */
export function parseMavenSummary(output = '') {
  const matches = [...String(output ?? '').matchAll(/Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+),\s*Skipped:\s*(\d+)/g)];
  if (!matches.length) return null;
  const m = matches[matches.length - 1];
  const [tests, failures, errors, skipped] = m.slice(1).map(Number);
  return { testFiles: null, tests, failed: failures + errors, skipped, passed: tests - failures - errors - skipped };
}

function runProblems(run, idx, sides) {
  const p = [];
  const at = 'runs[' + idx + ']';
  if (!run || typeof run !== 'object' || Array.isArray(run)) return [at + ': не объект'];
  const extra = Object.keys(run).filter((k) => !RUN_KEYS.includes(k));
  if (extra.length) p.push(at + ': лишние поля ' + extra.join(', '));
  if (!SIDES.includes(run.side)) p.push(at + ': неизвестная side ' + String(run.side));
  else if (sides && !sides.includes(run.side)) p.push(at + ': side ' + run.side + ' нет в sides');
  if (typeof run.command !== 'string' || !run.command.trim()) p.push(at + ': нет command');
  if (!Number.isInteger(run.exitCode)) p.push(at + ': exitCode не целое');
  if (typeof run.timedOut !== 'boolean') p.push(at + ': timedOut не boolean');
  else if (run.timedOut) p.push(at + ': таймаут - прогон не доказан');
  if (typeof run.durationSec !== 'number' || !(run.durationSec >= 0)) p.push(at + ': durationSec не число ≥ 0');
  for (const f of ['tests', 'passed', 'failed', 'skipped']) if (!isInt(run[f])) p.push(at + ': ' + f + ' не целое ≥ 0');
  if (!(run.testFiles === null || isInt(run.testFiles))) p.push(at + ': testFiles не целое ≥ 0 или null');
  if (isInt(run.tests) && isInt(run.passed) && isInt(run.failed) && isInt(run.skipped) && run.passed + run.failed + run.skipped !== run.tests) {
    p.push(at + ': passed+failed+skipped ≠ tests (' + run.passed + '+' + run.failed + '+' + run.skipped + ' ≠ ' + run.tests + ')');
  }
  return p;
}

/**
 * Проблемы evidence-файла: пустой список - approve можно писать.
 * requiredSides - стороны, которые коммит реально затрагивает (из git), а не то, что evidence о себе заявил.
 */
export function evidenceProblems({ evidence = null, card = '', commit = '', requiredSides = null } = {}) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return ['evidence не прочитан: нет файла или это не JSON-объект'];
  const problems = [];
  for (const key of EVIDENCE_KEYS) if (!(key in evidence)) problems.push('evidence: нет поля ' + key);
  const extra = Object.keys(evidence).filter((k) => !EVIDENCE_KEYS.includes(k));
  if (extra.length) problems.push('evidence: лишние поля ' + extra.join(', '));
  if (evidence.version !== EVIDENCE_VERSION) problems.push('evidence: version ' + String(evidence.version) + ' ≠ ' + EVIDENCE_VERSION);
  if (card && evidence.card !== card) problems.push('evidence от карточки ' + String(evidence.card) + ', а ревью по ' + card);
  if (!sameCommit(evidence.commit, commit)) {
    problems.push('evidence по коммиту ' + String(evidence.commit).slice(0, 10) + ', а ревью по ' + String(commit).slice(0, 10));
  }
  if (Number.isNaN(Date.parse(String(evidence.at)))) problems.push('evidence: at не дата');
  if (!/^[0-9a-f]{7,40}$/i.test(String(evidence.commit))) problems.push('evidence: commit не sha');
  const sides = Array.isArray(evidence.sides) ? evidence.sides : null;
  if (!sides) problems.push('evidence: sides не массив');
  else {
    if (sides.some((s) => !SIDES.includes(s))) problems.push('evidence: sides содержит неизвестную сторону');
    if (new Set(sides).size !== sides.length) problems.push('evidence: sides с дублями');
    for (const side of requiredSides ?? []) {
      if (!sides.includes(side)) problems.push('evidence: нет стороны ' + side + ', которую затрагивает коммит');
    }
  }
  const runs = Array.isArray(evidence.runs) ? evidence.runs : null;
  if (!runs) problems.push('evidence: runs не массив');
  else {
    runs.forEach((run, i) => problems.push(...runProblems(run, i, sides)));
    const seen = runs.map((r) => r && r.side);
    if (new Set(seen).size !== seen.length) problems.push('evidence: стороны прогонов повторяются');
    for (const side of requiredSides ?? []) {
      const run = runs.find((r) => r && r.side === side);
      if (!run) problems.push('evidence: нет прогона стороны ' + side);
      else if (run.exitCode !== 0) problems.push('evidence: прогон ' + side + ' красный (exit ' + run.exitCode + ')');
      else if (!(run.tests > 0)) problems.push('evidence: прогон ' + side + ' без чисел тестов');
      else if (run.failed !== 0) problems.push('evidence: прогон ' + side + ': failed ' + run.failed);
    }
    const computedOk = runs.length > 0
      ? runs.every((r) => r && r.exitCode === 0 && r.failed === 0 && r.tests > 0 && r.timedOut === false)
      : (sides ?? []).length === 0;
    if (evidence.ok !== true) problems.push('evidence: ok ≠ true - раннер не подтвердил зелёный прогон');
    else if (evidence.ok !== computedOk) problems.push('evidence: ok=true при красных/пустых прогонах - evidence врёт о себе');
  }
  return problems;
}

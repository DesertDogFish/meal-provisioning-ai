/**
 * Read-only снимок для ревью (reviewer-readonly).
 *
 * Ревьюер не кодит: текстовый запрет в брифе этого не гарантирует (4 случая за день:
 * k3484, k3486, k3488, k3740). Механика такая:
 *  - снимок - копия ровно одного коммита БЕЗ .git (коммитить некуда, ветки нет);
 *  - дерево запечатано: файлы 0444, каталоги 0555, запись падает EPERM/EACCES;
 *  - манифест хранит хэш дерева: если ревьюер снял защиту и что-то поправил,
 *    verify это увидит, и review-record не примет approve.
 *
 * Модуль работает с файлами, но не с git: создание снимка - review-checkout.mjs.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Манифест снимка: единственный файл, который не входит в хэш дерева. */
export const REVIEW_MANIFEST = '.review-manifest.json';
/** Каталоги/файлы, которые не принадлежат срезу: зависимости и сам манифест. */
const SKIP_NAMES = new Set([REVIEW_MANIFEST, 'node_modules']);

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const toPosix = (p) => p.split(path.sep).join('/');

/**
 * Обход дерева без перехода по ссылкам: junction node_modules - не часть снимка,
 * и запечатывать/хэшировать настоящий node_modules нельзя.
 */
function walkEntries(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_NAMES.has(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      out.push({ abs, rel: toPosix(path.relative(base, abs)), dir: true });
      walkEntries(abs, base, out);
    } else if (entry.isFile()) {
      out.push({ abs, rel: toPosix(path.relative(base, abs)), dir: false });
    }
  }
  return out;
}

/** Хэш дерева: по файлу sha256 + общий хэш отсортированного списка «путь:хэш». */
export function treeDigest(dir) {
  const entries = walkEntries(dir).filter((e) => !e.dir).sort((a, b) => a.rel.localeCompare(b.rel));
  const files = entries.map((e) => [e.rel, sha256(fs.readFileSync(e.abs))]);
  return { files: files.length, hash: sha256(files.map(([rel, h]) => rel + ':' + h).join('\n')), list: files.map(([rel]) => rel) };
}

export function reviewManifestPath(dir) {
  return path.join(dir, REVIEW_MANIFEST);
}

export function readReviewManifest(dir) {
  try { return JSON.parse(fs.readFileSync(reviewManifestPath(dir), 'utf8')); } catch { return null; }
}

/**
 * Записать манифест снимка. Вызывается ДО sealTree: после запечатывания файл только читается.
 */
export function writeReviewManifest(dir, { card, commit, reviewer = '', source = '', now = new Date() }) {
  const digest = treeDigest(dir);
  const manifest = {
    version: 1,
    card,
    commit,
    reviewer,
    source: source ? toPosix(path.resolve(source)) : '',
    createdAt: new Date(now).toISOString(),
    files: digest.files,
    treeHash: digest.hash,
  };
  fs.writeFileSync(reviewManifestPath(dir), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

/** Запечатать дерево: файлы 0444, каталоги 0555 (глубокие - первыми). */
export function sealTree(dir) {
  const entries = walkEntries(dir);
  for (const e of entries.filter((x) => !x.dir)) fs.chmodSync(e.abs, 0o444);
  for (const e of entries.filter((x) => x.dir).sort((a, b) => b.rel.length - a.rel.length)) fs.chmodSync(e.abs, 0o555);
  fs.chmodSync(dir, 0o555);
  return entries.length;
}

/** Снять защиту для штатного удаления снимка. */
export function unsealTree(dir) {
  if (!fs.existsSync(dir)) return 0;
  fs.chmodSync(dir, 0o755);
  const entries = walkEntries(dir);
  for (const e of entries.filter((x) => x.dir).sort((a, b) => a.rel.length - b.rel.length)) fs.chmodSync(e.abs, 0o755);
  for (const e of entries.filter((x) => !x.dir)) fs.chmodSync(e.abs, 0o666);
  const manifest = reviewManifestPath(dir);
  if (fs.existsSync(manifest)) fs.chmodSync(manifest, 0o666);
  return entries.length;
}

/** Файлы/каталоги, которые остались доступны на запись, - по ним «read-only» только на словах. */
export function writableEntries(dir) {
  const bad = [];
  for (const e of walkEntries(dir)) {
    try {
      if (fs.statSync(e.abs).mode & 0o222) bad.push(e.rel + (e.dir ? '/' : ''));
    } catch { /* исчез между обходом и проверкой - это поймает хэш */ }
  }
  return bad;
}

/**
 * Проверка снимка перед вердиктом: тот ли коммит/карточка, дерево не менялось,
 * у ревьюера нет права коммита (.git) и запись действительно закрыта.
 * Возвращает { ok, problems, manifest, digest }.
 */
export function verifyReviewDir(dir, { card = '', commit = '' } = {}) {
  const problems = [];
  if (!dir) return { ok: false, problems: ['не передан каталог снимка (--review-dir)'], manifest: null, digest: null };
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return { ok: false, problems: ['снимка ревью нет: ' + dir], manifest: null, digest: null };
  }
  const manifest = readReviewManifest(dir);
  if (!manifest) return { ok: false, problems: ['в снимке нет ' + REVIEW_MANIFEST + ': это не снимок ревью'], manifest: null, digest: null };
  if (card && manifest.card !== card) problems.push(`снимок от карточки ${manifest.card}, а ревью по ${card}`);
  // Короткий sha допустим: сравниваем и префиксом (review-record принимает sha из git log).
  const sameCommit = (a, b) => {
    const x = String(a).toLowerCase();
    const y = String(b).toLowerCase();
    return x === y || (x.length >= 7 && y.startsWith(x)) || (y.length >= 7 && x.startsWith(y));
  };
  if (commit && !sameCommit(manifest.commit, commit)) {
    problems.push(`снимок от коммита ${String(manifest.commit).slice(0, 10)}, а ревью по ${String(commit).slice(0, 10)}`);
  }
  if (fs.existsSync(path.join(dir, '.git'))) problems.push('в снимке есть .git: у ревьюера остаётся право коммита');
  const digest = treeDigest(dir);
  if (digest.hash !== manifest.treeHash) {
    problems.push(`дерево снимка изменилось (${digest.files} файлов, хэш ${digest.hash.slice(0, 12)} ≠ ${String(manifest.treeHash).slice(0, 12)}): ревьюер правил срез`);
  }
  const writable = writableEntries(dir);
  if (writable.length) problems.push(`доступны на запись: ${writable.slice(0, 5).join(', ')}${writable.length > 5 ? ' …' : ''} - снимок не запечатан`);
  return { ok: problems.length === 0, problems, manifest, digest };
}

/** Пути снимков ищутся рядом с деревом кодера и не пересекаются с worktree писателей. */
export function defaultReviewDir({ source, card }) {
  return path.resolve(path.dirname(path.resolve(source)), `wt-review-${card}`);
}

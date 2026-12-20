/**
 * process-14.12 (волна 1, карточка 2): staged ⊆ файлы карточки — только для продуктовых путей.
 * Процессные пути (scripts/, tasks/, docs/, журналы) разрешены всегда: их коммитит оркестратор
 * пачками закрытий. Продуктовые пути (k5980: product.sourcePrefixes из настроек) сверяются
 * со списком «файлы:» активных карточек (In Progress/Review) в файлах задач.
 */
import { productSourcePrefixes } from '../runtime-paths.mjs';

export function parseAllowedFiles(taskText) {
  const out = new Set();
  for (const m of String(taskText ?? '').matchAll(/файлы:\s*([^\n;]+)/gi)) {
    for (const token of m[1].split(/[\s,]+/)) {
      const clean = token.replace(/^[([>]+/, '').replace(/[)\].,]+$/, '');
      if (!clean || /[<>]/.test(clean)) continue;
      // обычное имя - короткое расширение; dotfile может быть длиннее (.semgrepignore)
      const hasExtension = /\.[a-z]{1,10}$/i.test(clean);
      const isDotfile = /^\.[\w.-]+$/.test(clean);
      if (/^[\w./*-]+$/.test(clean) && (clean.includes('/') || clean.includes('*') || hasExtension || isDotfile)) {
        out.add(clean.replace(/^\.\//, ''));
      }
    }
  }
  return [...out];
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- вход не пользовательский: паттерн из файла задачи, все спецсимволы RegExp экранированы строкой выше
  return new RegExp('^' + escaped + '$');
}

export function matchAllowed(pattern, filePath) {
  const pat = String(pattern ?? '').replace(/^\.\//, '');
  const p = String(filePath ?? '').replace(/^\.\//, '');
  if (!pat) return false;
  if (pat.endsWith('/')) return p.startsWith(pat);
  if (pat.includes('*')) return globToRegExp(pat).test(p);
  if (p === pat) return true;
  if (!/\.[a-z0-9]+$/i.test(pat)) return p.startsWith(pat.replace(/\/?$/, '/'));
  return false;
}

/** Префиксы продукта в каноне: без '\\', без './' и с одним завершающим '/'. */
export function normalizeSourcePrefixes(prefixes = []) {
  const out = [];
  for (const raw of prefixes ?? []) {
    if (raw === null || raw === undefined) continue;
    const prefix = String(raw).trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    if (prefix && !out.includes(prefix + '/')) out.push(prefix + '/');
  }
  return out;
}

/**
 * Продуктовый ли путь. sourcePrefixes не задан - из product.sourcePrefixes store;
 * явный список (в том числе пустой) важнее настройки: тест проверяет границы без store.
 */
export function isProductPath(filePath, { sourcePrefixes } = {}) {
  const prefixes = normalizeSourcePrefixes(sourcePrefixes === undefined ? productSourcePrefixes() : sourcePrefixes);
  const p = String(filePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  return prefixes.some((prefix) => p.startsWith(prefix));
}

/**
 * Процессные файлы, которые срез коммитит всегда (решение владельца 16.12.2026, k4363):
 * кандидат в практики дописывается в конце работы, но его может не быть в строке «файлы:» карточки.
 */
export const PROCESS_ALWAYS_ALLOWED = ['docs/practices.md'];

export function stagedScopeProblems({ staged = [], allowedPatterns = [], overrideReason = '', sourcePrefixes } = {}) {
  if (String(overrideReason ?? '').trim()) return { blocked: [], override: String(overrideReason).trim() };
  const allowed = [...PROCESS_ALWAYS_ALLOWED, ...(allowedPatterns ?? [])];
  // Один снимок настройки на вызов: isProductPath не ходит в store по каждому файлу.
  const prefixes = sourcePrefixes === undefined ? productSourcePrefixes() : sourcePrefixes;
  const blocked = (staged ?? [])
    .map((f) => String(f).trim())
    .filter(Boolean)
    .filter((f) => isProductPath(f, { sourcePrefixes: prefixes }))
    .filter((f) => !allowed.some((pat) => matchAllowed(pat, f)));
  return { blocked, override: null };
}

/**
 * Файлы, которые стейджит срез: PROCESS_ALWAYS_ALLOWED всегда, остальное - по списку карточки.
 * Пустой список карточки сохраняет прежнее поведение: стейджатся все изменённые файлы.
 */
export function sliceFiles(files = [], allowedPatterns = []) {
  if (!(allowedPatterns ?? []).length) return [...(files ?? [])];
  const patterns = [...PROCESS_ALWAYS_ALLOWED, ...allowedPatterns];
  return (files ?? []).filter((f) => patterns.some((pat) => matchAllowed(pat, f)));
}

/** Файлы и объём из минимального lite-брифа: «Файлы среза: N · строк: M» и список под ней. */
export function parseBriefSlice(brief) {
  const text = String(brief ?? '');
  const volume = text.match(/^Файлы среза:\s*(\d+)\s*·\s*строк:\s*(.+)$/m);
  const section = text.split(/^## /m).find((s) => s.startsWith('Файлы среза')) || '';
  const files = [...section.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
  const linesText = volume ? volume[2].trim() : '';
  const lines = linesText && linesText !== 'не указано' && Number.isFinite(Number(linesText)) ? Number(linesText) : null;
  return { declared: volume ? Number(volume[1]) : null, linesText, lines, files };
}

/**
 * k5809: границы лёгкого среза - объём брифа и факта плюс файлы карточки.
 * Один список причин для spawn-guard (до старта) и slice (до коммита): правило не двоится.
 */
export function liteScopeProblems({ cfg = {}, brief = {}, changed = {}, cardFiles = [] } = {}) {
  const problems = [];
  const maxFiles = Number(cfg.maxFiles ?? 3);
  const maxLines = Number(cfg.maxLines ?? 40);
  const briefFiles = brief.files ?? [];
  if (briefFiles.length > maxFiles) problems.push(`файлов ${briefFiles.length} > liteWork.maxFiles ${maxFiles}`);
  if (brief.lines != null && brief.lines > maxLines) problems.push(`строк ${brief.lines} > liteWork.maxLines ${maxLines}`);
  const changedFiles = changed.files ?? [];
  if (changedFiles.length > maxFiles) problems.push(`фактически файлов ${changedFiles.length} > liteWork.maxFiles ${maxFiles}`);
  if (changed.lines != null && changed.lines > maxLines) problems.push(`фактически строк ${changed.lines} > liteWork.maxLines ${maxLines}`);
  if (cardFiles.length) {
    const outside = briefFiles.filter((f) => !cardFiles.some((pat) => matchAllowed(pat, f)));
    if (outside.length) problems.push(`вне списка «файлы:» карточки: ${outside.join(', ')}`);
  }
  return problems;
}

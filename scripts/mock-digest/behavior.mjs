/**
 * k4008: индекс поведения макета по его скриптам (без выдумывания семантики).
 */
import fs from 'node:fs';
import path from 'node:path';

/** Склеивает скрипты макета в behavior.js и запоминает смещения строк. */
export function buildBehavior(scripts, mockFile) {
  const dir = path.dirname(mockFile);
  const parts = [];
  const chunks = [];
  let line = 1;
  for (const s of scripts || []) {
    let text;
    let label;
    if (s.src) {
      label = s.src;
      if (/^https?:|^data:/i.test(s.src)) {
        text = '/* внешний скрипт не скачан: ' + s.src + ' */';
      } else {
        const file = path.resolve(dir, s.src.replace(/^\/+/, ''));
        try { text = fs.readFileSync(file, 'utf8'); } catch { text = '/* нет файла скрипта: ' + s.src + ' */'; }
      }
    } else {
      label = 'inline #' + s.index;
      text = s.text || '';
    }
    const header = '/* === script #' + s.index + ': ' + label + ' === */';
    parts.push(header + '\n' + text);
    const startLine = line + 1;
    chunks.push({ index: s.index, label, startLine, text });
    line += 1 + text.split('\n').length;
  }
  return { text: parts.join('\n'), chunks, lineCount: line };
}

const addRef = (map, key, line) => {
  if (!key || !map) return;
  let arr = map.get(key);
  if (!arr) { arr = []; map.set(key, arr); }
  if (!arr.includes(line) && arr.length < 25) arr.push(line);
};

/** Индекс функций, обработчиков, селекторов, data-* и состояний скриптов. */
export function analyzeBehavior(bundle) {
  const functions = [];
  const fnSeen = new Set();
  const listeners = [];
  const selectors = new Map();
  const dataAttrs = new Map();
  const stateRefs = [];
  const ids = new Set();
  const classes = new Set();
  const dataNames = new Set();
  const reQuery = /querySelector(?:All)?\(\s*['"]([^'"]+)['"]/g;
  const reById = /getElementById\(\s*['"]([^'"]+)['"]/g;
  const reClosest = /closest\(\s*['"]([^'"]+)['"]/g;
  const reDollar = /(?:^|[^\w$])\$\(\s*['"]([^'"]+)['"]/g;
  const reData = /data-[a-z0-9-]+/gi;
  const reFn = /function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  const reFnVar = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/g;
  const reListener = /addEventListener\(\s*['"]([^'"]+)['"]/;
  const reState = /classList|hidden|data-stage|location\.hash|URLSearchParams|setStage|applyMockStage|\.open\b/;
  const collectSelector = (sel, ln) => {
    const clean = String(sel || '').trim();
    if (!clean) return;
    addRef(selectors, clean, ln);
    for (const m of clean.matchAll(/#([A-Za-z_][\w-]*)/g)) ids.add(m[1]);
    for (const m of clean.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(m[1]);
    for (const m of clean.matchAll(/\[([^\]=~^$*|]+)/g)) {
      const name = m[1].trim();
      if (name.startsWith('data-')) dataNames.add(name);
    }
  };
  for (const chunk of bundle.chunks) {
    const lines = String(chunk.text || '').split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const ln = chunk.startLine + i;
      const s = lines[i];
      if (!s.trim()) continue;
      for (const m of s.matchAll(reFn)) {
        if (!fnSeen.has(m[1]) && functions.length < 150) { fnSeen.add(m[1]); functions.push({ name: m[1], line: ln }); }
      }
      for (const m of s.matchAll(reFnVar)) {
        if (!fnSeen.has(m[1]) && functions.length < 150) { fnSeen.add(m[1]); functions.push({ name: m[1], line: ln }); }
      }
      if (reListener.test(s) || s.includes('addEventListener')) {
        const ev = s.match(reListener);
        if (listeners.length < 100) listeners.push({ line: ln, event: ev ? ev[1] : '', snippet: s.trim().slice(0, 120) });
      }
      for (const m of s.matchAll(reQuery)) collectSelector(m[1], ln);
      for (const m of s.matchAll(reById)) collectSelector('#' + m[1], ln);
      for (const m of s.matchAll(reClosest)) collectSelector(m[1], ln);
      for (const m of s.matchAll(reDollar)) {
        const raw = m[1];
        collectSelector(/^[A-Za-z_][\w-]*$/.test(raw) ? '#' + raw : raw, ln);
      }
      for (const m of s.matchAll(reData)) {
        const name = m[0].toLowerCase();
        dataNames.add(name);
        addRef(dataAttrs, name, ln);
      }
      if (reState.test(s) && stateRefs.length < 80) stateRefs.push({ line: ln, snippet: s.trim().slice(0, 120) });
    }
  }
  return {
    functions, listeners, selectors: [...selectors.entries()].map(([selector, lines]) => ({ selector, lines })),
    dataAttrs: [...dataAttrs.entries()].map(([name, lines]) => ({ name, lines })),
    stateRefs, ids: [...ids], classes: [...classes], dataNames: [...dataNames],
  };
}

/** Находит JSON-подобные константы скриптов (для data.json). */
export function extractJsonConstants(text) {
  const out = {};
  const re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*/g;
  let m;
  let total = 0;
  while ((m = re.exec(text))) {
    const name = m[1];
    const start = re.lastIndex;
    const ch = text[start];
    if (ch !== '{' && ch !== '[') continue;
    let depth = 0;
    let inStr = null;
    let esc = false;
    let end = -1;
    for (let i = start; i < text.length; i += 1) {
      const c = text[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === inStr) inStr = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '\'') { inStr = c; continue; }
      if (c === '{' || c === '[') depth += 1;
      else if (c === '}' || c === ']') {
        depth -= 1;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) continue;
    const raw = text.slice(start, end);
    try {
      const parsed = JSON.parse(raw);
      if (total + raw.length > 200000) break;
      out[name] = parsed;
      total += raw.length;
    } catch { /* не JSON-подобная константа */ }
  }
  return Object.keys(out).length ? out : null;
}

/** Компактный behavior-index.md. */
export function formatBehaviorIndex(bundle, index, hidden = []) {
  const lines = [];
  lines.push('# Индекс поведения макета');
  lines.push('');
  lines.push('Скриптов: ' + bundle.chunks.length + ', строк: ' + bundle.lineCount
    + ', функций: ' + index.functions.length + ', обработчиков: ' + index.listeners.length
    + ', селекторов: ' + index.selectors.length + ', data-*: ' + index.dataAttrs.length);
  lines.push('');
  lines.push('## Функции (строка behavior.js)');
  if (!index.functions.length) lines.push('- нет');
  for (const f of index.functions) lines.push('- ' + f.name + ' — L' + f.line);
  lines.push('');
  lines.push('## Обработчики (addEventListener)');
  if (!index.listeners.length) lines.push('- нет');
  for (const l of index.listeners) lines.push('- L' + l.line + (l.event ? ' [' + l.event + ']' : '') + ': ' + l.snippet);
  lines.push('');
  lines.push('## Используемые селекторы/id/data-*');
  for (const s of index.selectors.slice(0, 80)) lines.push('- ' + s.selector + ' — L' + s.lines.join(','));
  if (index.selectors.length > 80) lines.push('- … ещё ' + (index.selectors.length - 80) + ' селекторов (см. digest.json)');
  if (index.dataAttrs.length) {
    lines.push('');
    lines.push('data-*: ' + index.dataAttrs.slice(0, 40).map((d) => d.name + ' (L' + d.lines.join(',') + ')').join(', '));
  }
  lines.push('');
  lines.push('## Кандидаты состояний/подэкранов');
  if (!hidden.length) lines.push('- скрытых элементов в DOM нет');
  for (const h of hidden.slice(0, 40)) lines.push('- скрыт: ' + h.tag + (h.id ? '#' + h.id : '') + (h.cls ? '.' + h.cls.split(/\s+/).slice(0, 2).join('.') : '') + ' (' + h.reason + ')');
  if (hidden.length > 40) lines.push('- … ещё ' + (hidden.length - 40) + ' скрытых');
  for (const r of index.stateRefs.slice(0, 30)) lines.push('- L' + r.line + ': ' + r.snippet);
  lines.push('');
  lines.push('Семантику не выдумывать: спорное читать в behavior.js по номеру строки.');
  return lines.join('\n');
}

#!/usr/bin/env node
/**
 * process-14.12 (P2): подтверждённые гипотезы перестают быть гипотезами —
 * это правила. Они уходят в scripts/confirmed-rules.json (полный текст гипотезы
 * и доказательства), чтобы список H в инжекте можно было держать коротким (≤10).
 */
import fs from 'node:fs';
import path from 'node:path';

import { REGISTRY_MD, parseRegistry } from '../guard/lib/hypothesis-registry.mjs';
import { productFile } from '../runtime-paths.mjs';

// Реестр правил - файл продукта: в изоляции писать его некуда и незачем.
const OUT = productFile('confirmed-rules.json');
const ARCHIVE = 'tasks/archive/improvement-cycle-history.md';

/**
 * Полный разбор: статус и доказательство — parseRegistry (один владелец разбора,
 * учитывает старые форматы строк), текст гипотезы — целиком из строки таблицы,
 * а не обрезок в 70 символов из parseRegistry.text.
 */
export function parseConfirmedRules(text) {
  const rows = parseRegistry(text).filter((r) => /^подтверждена/i.test(String(r.status ?? '')));
  const fullText = new Map();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^\|\s*(H\d+)\s*\|/);
    if (!m) continue;
    const cells = line.split('|').map((c) => c.trim());
    fullText.set(m[1], cells[3] || cells.filter(Boolean)[2] || '');
  }
  return rows.map((r) => ({ id: r.id, rule: fullText.get(r.id) ?? r.text, evidence: r.evidence, at: r.date }));
}

export function collectConfirmedRules(liveText, archiveText) {
  const byId = new Map();
  for (const r of parseConfirmedRules(archiveText)) byId.set(r.id, r);
  for (const r of parseConfirmedRules(liveText)) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  if (!OUT || !fs.existsSync(path.dirname(OUT))) {
    console.log('product.scriptsDir не настроен или каталога нет: реестр правил продукта не пишется');
    process.exit(0);
  }
  const live = fs.existsSync(REGISTRY_MD) ? fs.readFileSync(REGISTRY_MD, 'utf8') : '';
  const archive = fs.existsSync(ARCHIVE) ? fs.readFileSync(ARCHIVE, 'utf8') : '';
  const rules = collectConfirmedRules(live, archive);
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), rules }, null, 2) + '\n');
  console.log(`правила: ${rules.length} подтверждённых H → ${OUT}`);
}

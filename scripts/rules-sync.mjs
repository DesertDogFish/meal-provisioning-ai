#!/usr/bin/env node
/**
 * process-14.12 (P2): подтверждённые гипотезы перестают быть гипотезами —
 * это правила. Они уходят в scripts/confirmed-rules.json, чтобы список H
 * в инжекте можно было держать коротким (≤10), не теряя ни одного правила.
 */
import fs from 'node:fs';

import { loadRegistry } from './lib/hypothesis-registry.mjs';

const OUT = 'scripts/confirmed-rules.json';
const rows = loadRegistry().rows.filter((r) => /^подтверждена/i.test(String(r.status ?? '')));
const rules = rows.map((r) => ({ id: r.id, rule: String(r.text ?? ''), evidence: String(r.evidence ?? ''), at: String(r.date ?? '') }));
let archive = '';
try { archive = fs.readFileSync('tasks/archive/improvement-cycle-history.md', 'utf8'); } catch { /* нет архива */ }
const known = new Set(rules.map((r) => r.id));
for (const m of archive.matchAll(/^\|\s*(H\d+)\s*\|[^\n]*подтверждена/gm)) {
  if (!known.has(m[1])) rules.push({ id: m[1], rule: '(архивная формулировка)', evidence: '', at: '' });
}
rules.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), rules }, null, 2) + '\n');
console.log(`правила: ${rules.length} подтверждённых H → ${OUT}`);

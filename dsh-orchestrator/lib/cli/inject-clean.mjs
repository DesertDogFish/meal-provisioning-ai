#!/usr/bin/env node
/**
 * process-14.12 (P1-2): убрать из инжекта мёртвые H (снятые без наблюдений).
 *   node scripts/inject-clean.mjs            показать, что было бы убрано
 *   node scripts/inject-clean.mjs --apply    переписать строку «Гипотезы в инжекте»
 * Архивные подтверждённые гипотезы не трогаются: их правила обязаны доходить до брифа.
 */
import fs from 'node:fs';

import { injectDeadIds, cleanInjectLine } from '../guard/lib/inject-hygiene.mjs';
import { loadRegistry } from '../guard/lib/hypothesis-registry.mjs';

const injectPath = 'scripts/inject-template.md';
const inject = fs.readFileSync(injectPath, 'utf8');
const cycle = fs.readFileSync('tasks/improvement-cycle.md', 'utf8');
const retro = fs.existsSync('tasks/retro-log.md') ? fs.readFileSync('tasks/retro-log.md', 'utf8') : '';
const observed = new Set([...cycle.matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+\d+\)/g)].map((m) => m[1]));
const currentIteration = Math.max(0, ...[...retro.matchAll(/^## Итерация (\d+)/gm)].map((m) => Number(m[1])));
const dead = injectDeadIds({ injectText: inject, rows: loadRegistry().rows, observedIds: observed, currentIteration });
console.log(dead.length ? `мёртвые H в инжекте: ${dead.join(', ')}` : 'мёртвых H в инжекте нет');
if (dead.length && process.argv.includes('--apply')) {
  fs.writeFileSync(injectPath, cleanInjectLine(inject, dead), 'utf8');
  console.log('инжект очищен');
}

// k5926: контракт файла методики оценки в бандле — ссылки, обязательные разделы и
// отсутствие продуктных имён/путей. Числа констант в доке должны совпадать с теми,
// что внедряет k5929 (MIN_TRUST=5, SHRINK=4), иначе методика и код разъедутся.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(HERE, '../../instructions/dsh-orchestrator');
const doc = fs.readFileSync(path.join(SKILL_ROOT, 'references/estimation.md'), 'utf8');
const skill = fs.readFileSync(path.join(SKILL_ROOT, 'SKILL.md'), 'utf8');
const checkScript = fs.readFileSync(path.join(SKILL_ROOT, 'scripts/check.mjs'), 'utf8');

describe('references/estimation.md: методика оценки карточек', () => {
  it('содержит обязательные разделы и константы методики', () => {
    for (const marker of [
      '## 1. Что оцениваем',
      '## 2. Шкала C1–C5',
      '## 3. Как ставить C и estimateMinutes',
      '## 4. Факт и калибровка',
      '## 5. Прогноз и интервал',
      '## 6. Качество прогноза и бэктест',
      '## 7. Где это видно в процессе',
      '## 8. Что делать при провале прогноза',
      '## 9. Источники и что взято',
      '## 11. Внедрение в код',
    ]) assert.ok(doc.includes(marker), 'нет раздела ' + marker);
    for (const marker of [
      'C1', 'C5', 'P50', 'P80', 'P10', 'P90', 'MedAPE', '±30%', 'bias%',
      'LOO', 'rolling-origin', 'MIN_TRUST = 5', 'SHRINK = 4', 'N = 180',
      'work_unknown', 'excluded_wait', 'excluded_empty', 'blocked',
      'estimateMinutes', 'complexity', 'spawn-guard', 'card_create',
    ]) assert.ok(doc.includes(marker), 'нет термина ' + marker);
  });

  it('ссылается минимум на 8 внешних источников с URL', () => {
    const urls = [...new Set(doc.match(/https:\/\/[^\s,)]+/g) ?? [])];
    assert.ok(urls.length >= 8, 'URL источников: ' + urls.length);
    for (const url of [
      'https://arxiv.org/abs/1302.2544',
      'https://en.wikipedia.org/wiki/Reference_class_forecasting',
      'https://en.wikipedia.org/wiki/Cone_of_uncertainty',
      'https://en.wikipedia.org/wiki/Three-point_estimation',
      'https://www.mountaingoatsoftware.com/agile/planning-poker',
      'https://www.mountaingoatsoftware.com/agile/story-points',
      'https://www.mountaingoatsoftware.com/agile/user-stories/story-splitting',
      'https://otexts.com/fpp3/accuracy.html',
      'https://otexts.com/fpp3/tscv.html',
    ]) assert.ok(doc.includes(url), 'нет ссылки ' + url);
  });

  it('универсален: без продуктных имён и путей проекта', () => {
    assert.equal(/meal-provisioning|provision|tasks\/|src\/|backend\/|\btrips\b/i.test(doc), false);
  });

  it('связан из SKILL.md и проверяется check.mjs', () => {
    assert.ok(skill.includes('`references/estimation.md`'));
    assert.ok(checkScript.includes("'references/estimation.md'"));
  });
});

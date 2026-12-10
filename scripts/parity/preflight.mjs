/**
 * Пре-флайт гейта паритета: проверить конфиг ДО прогона, чтобы не тратить 8 секунд
 * и не читать «расхождения», которых нет.
 *
 * Зачем: за заход 10.12.2026 трижды разбирали «красный гейт», который красный не из-за
 * продукта: (1) у экрана не было секции в selector-map (гейт брал не ту стадию),
 * (2) роли зависели от данных (у полигона нет ручных позиций), (3) полоса ролей
 * не собиралась, потому что мок — демо-данные. Каждый такой разбор — 10–20 минут.
 *
 * Использование:
 *   node scripts/parity/preflight.mjs                 # все экраны из карты
 *   node scripts/parity/preflight.mjs m-trips trip-itog
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MAP = path.join(ROOT, 'scripts/parity/selector-map.json');
const LAB = path.join(ROOT, 'provisions/design-lab');

const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
const screens = map.screens || {};
const names = only.length ? only : Object.keys(screens);

let problems = 0;
const line = (ok, name, msg) => {
  if (!ok) problems += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${msg ? ' — ' + msg : ''}`);
};

for (const name of names) {
  const cfg = screens[name];
  if (!cfg) {
    line(false, name, 'нет секции screens[<slug>] в selector-map.json — гейт возьмёт стадию/ширину по умолчанию и выдаст ложные расхождения');
    continue;
  }
  const mock = cfg.mock ? path.join(LAB, cfg.mock) : null;
  if (!mock) line(false, name, 'не задан mock');
  else if (!fs.existsSync(mock)) line(false, name, `мока нет: ${path.relative(ROOT, mock)}`);
  else line(true, name, `mock=${cfg.mock} stage=${cfg.stage || '—'} width=${cfg.width || '—'} roles=${(map.map || []).length}`);

  if (cfg.stage && fs.existsSync(mock)) {
    const html = fs.readFileSync(mock, 'utf8');
    const has =
      html.includes(`data-stage="${cfg.stage}"`) ||
      html.includes(`id="v-${cfg.stage}"`) ||
      html.includes(`data-st="${cfg.stage}"`) ||
      html.includes(`id="st-${cfg.stage}"`);
    line(has, name, has ? `стадия ${cfg.stage} есть в моке` : `стадии «${cfg.stage}» нет в ${cfg.mock} — приложение откроется на другой стадии`);
  }
  if (cfg.clicks && !Array.isArray(cfg.clicks)) line(false, name, 'clicks должен быть массивом');
}

console.log(problems ? `\nпре-флайт: ${problems} проблем(ы)` : '\nпре-флайт: чисто');
if (problems) process.exitCode = 1;

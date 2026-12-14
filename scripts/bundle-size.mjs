/**
 * k2040 (совет #9): корректный замер бандла - PWA-артефакты отдельно от приложения.
 *
 * CI-гейт gzip-ил ВСЕ .js из dist, включая сгенерированные sw.js и pwa/*.js
 * (service worker и его рантайм). Это не код приложения: их вес раздувал
 * baseline и прятал реальный размер фронта. Теперь приложение считается
 * отдельно, PWA печатается отдельной строкой с пояснением.
 *
 *   node scripts/bundle-size.mjs [--dist dist] [--baseline 400] [--json]
 * exit 1 - если код приложения тяжелее baseline*1.05 (вес PWA не влияет).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const LIMIT_FACTOR = 1.05;
// k2034: решение владельца B (13.12.2026) - baseline 400, лимит +5% = 420. После k1665 прижмём к факту.
export const DEFAULT_BASELINE = 385;

/**
 * PWA-артефакты: service worker (sw.js), его рантайм (pwa/*.js, workbox-*.js,
 * registerSW.js) и манифест. Всё это генерирует сборка, а не пишет разработчик.
 */
export function isPwaArtifact(file) {
  const p = String(file).replace(/\\/g, '/').replace(/^\.?\//, '');
  return /(^|\/)sw\.js$/.test(p)
    || /(^|\/)pwa\//.test(p)
    || /(^|\/)workbox-[^/]+\.js$/.test(p)
    || /(^|\/)registerSW\.js$/.test(p)
    || /(^|\/)manifest\.webmanifest$/.test(p);
}

/** Классификация файла dist: 'app' (код приложения) или 'pwa'. */
export function classifyBundleFile(file) {
  return isPwaArtifact(file) ? 'pwa' : 'app';
}

/** Сводка по [{ file, gzip }] (gzip в байтах): приложение, PWA и общий итог в KB. */
export function summarizeSizes(rows = []) {
  const kb = (n) => +(n / 1024).toFixed(2);
  const sum = (list) => list.reduce((s, r) => s + r.gzip, 0);
  const app = rows.filter((r) => classifyBundleFile(r.file) === 'app');
  const pwa = rows.filter((r) => classifyBundleFile(r.file) === 'pwa');
  return {
    app: kb(sum(app)),
    pwa: kb(sum(pwa)),
    total: kb(sum(rows)),
    appFiles: app.length,
    pwaFiles: pwa.map((r) => r.file.replace(/\\/g, '/')),
  };
}

/** Лимит baseline*1.05 считается только по коду приложения. */
export function exceedsLimit(appKb, baseline = DEFAULT_BASELINE) {
  const limit = +(baseline * LIMIT_FACTOR).toFixed(2);
  return { limit, over: appKb > limit };
}

if (process.argv[1] && /bundle-size\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))) {
  const arg = (n, d) => {
    const i = process.argv.indexOf('--' + n);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
  };
  const dist = arg('dist', 'dist');
  const baseline = Number(arg('baseline', DEFAULT_BASELINE));
  const rows = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.js')) rows.push({ file: path.relative(dist, full), gzip: zlib.gzipSync(fs.readFileSync(full)).length });
    }
  };
  walk(dist);
  const s = summarizeSizes(rows);
  const { limit, over } = exceedsLimit(s.app, baseline);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ ...s, baseline, limit, over }, null, 2));
  } else {
    console.log('bundle: приложение ' + s.app + ' KB gzip (' + s.appFiles + ' файлов) · PWA ' + s.pwa + ' KB отдельно (' + (s.pwaFiles.join(', ') || 'нет') + ') · всего ' + s.total);
    console.log('лимит: baseline ' + baseline + ' +5% = ' + limit + ' KB → ' + (over ? 'ПРЕВЫШЕН' : 'ок'));
  }
  if (over) process.exit(1);
}

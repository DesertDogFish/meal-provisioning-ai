#!/usr/bin/env node
/**
 * k1678: mock-слой не отгружается в прод-сборке.
 *
 *   node scripts/check-mock-isolation.mjs [--dist dist]
 *
 * Почему проверка по артефакту, а не по конфигу: mockServer/mockPersistence попадают
 * в dist только если ветка их импорта не стала статически мёртвой (`import.meta.env.PROD`
 * + `VITE_ENABLE_MOCK`), и тогда демо-данные и mock-сервер скачивает КАЖДЫЙ пользователь
 * PWA через precache (src/pwa/precacheManifest.js кэширует все ассеты). Намерение видно
 * в коде, факт — только в собранном dist.
 *
 * Явная демо-сборка (`VITE_ENABLE_MOCK=true`, стенд/демо) вправе содержать mock:
 * тогда check печатает найденное и не валит прогон. В CI сборка без флага.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const get = (key, def) => {
  const i = args.indexOf('--' + key);
  return i >= 0 ? args[i + 1] : def;
};
const DIST = path.resolve(get('dist', 'dist'));
const mockAllowed = process.env.VITE_ENABLE_MOCK === 'true';

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

if (!fs.existsSync(DIST)) {
  console.error(`✗ нет каталога сборки ${DIST} — сначала npm run build`);
  process.exit(2);
}

const mockAssets = walk(DIST)
  .filter((f) => /mock/i.test(path.basename(f)))
  .map((f) => path.relative(DIST, f).split(path.sep).join('/'));

let mockPrecache = [];
const manifestFile = path.join(DIST, 'precache-manifest.json');
if (fs.existsSync(manifestFile)) {
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  } catch (e) {
    console.error(`✗ precache-manifest.json не читается: ${e.message}`);
    process.exit(2);
  }
  const urls = Array.isArray(manifest?.urls) ? manifest.urls : Array.isArray(manifest) ? manifest : [];
  mockPrecache = urls.filter((u) => /mock/i.test(String(u)));
} else {
  console.error('✗ в dist нет precache-manifest.json — сборка неполная');
  process.exit(2);
}

const problems = [...mockAssets.map((f) => `dist/${f}`), ...mockPrecache.map((u) => `precache ${u}`)];
if (!problems.length) {
  console.log('✓ mock-слой не попал в прод-артефакт и precache');
  process.exit(0);
}
if (mockAllowed) {
  console.log(`· mock разрешён VITE_ENABLE_MOCK=true: ${problems.length} (${problems.slice(0, 4).join(', ')})`);
  process.exit(0);
}
console.error(`✗ mock-слой в прод-артефакте: ${problems.length}`);
for (const p of problems.slice(0, 10)) console.error('  ' + p);
console.error('  причина: ветка импорта mockServer не статически мёртвая (или сборка с VITE_ENABLE_MOCK=true)');
process.exit(1);

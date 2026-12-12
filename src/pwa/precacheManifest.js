/**
 * Задача 05.12.2026 «офлайн-перезагрузка любой страницы».
 *
 * Пишет в корень dist список файлов оболочки (`precache-manifest.json`):
 * главный чанк /assets/index-*.js, CSS, шрифты первого пейнта, boot-парус и
 * иконки — точные URL, вырезанные из СОБРАННОГО index.html плагином
 * pwa-assets (vite.config.js). Запускается в `closeBundle`, т.е. только build.
 *
 * Почему отдельным файлом, а не константой в sw.js: хэши чанков меняются
 * каждую сборку, вписать их руками нельзя. Почему дефолтный список — путь
 * воркера «на все случаи» (сеть, офлайн-повтор, каталог бандла): манифест
 * пишется только в нашей сборке, а форк/переупаковка без вит-конфига до сих
 * пор работает как раньше.
 *
 * Сам разбор ссылок — в src/pwa/swStrategies.js (extractIndexAssets): это же
 * правило покрыто юнит-тестом, чтобы воркер и генератор не разъехались.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildPrecacheList, sanitizePrecacheList } from './swStrategies.js';
import './swCacheRules.js';

export const PRECACHE_MANIFEST_FILE = 'precache-manifest.json';

/**
 * @param {string} outDir каталог сборки (dist)
 * @returns {{ file: string, urls: string[] }}
 */
/**
 * Ленивые чанки маршрутов (React.lazy в App.tsx): TripsPage, TripDetailPage и
 * др. В index.html их нет — они отрабатывают только при первом переходе.
 *
 * Без них офлайн-перезагрузка ЛЮБОГО маршрута, кроме открытого ранее онлайн,
 * оставалась на boot-лоадере: документ SW отдавал из кэша, а чанк страницы
 * приложение не находило (провал OFFLINE-F1/F2, 05.12.2026). Тянуть их при
 * install дорого по сети, но офлайн-приложение из этого и состоит; чанки
 * immutable (хэш в имени), правки переносит новая сборка + новое имя кэша.
 *
 * @param {string} outDir каталог сборки (dist)
 * @returns {string[]} URL вида /assets/*.js
 */
/**
 * Что из dist/assets попадает в precache: код, стили, шрифты и картинки бандла.
 *
 * Почему не только `.js`: картинки и шрифты из CSS лежат в dist/assets с хэшем
 * и офлайн отсутствовали — экран входа ждал недоступный фон (прогон
 * 05.12.2026: офлайн-reload, 11 чанков/CSS 200, а sea-login-*.webp и
 * unbounded-*.woff2 — net::ERR_FAILED).
 */
const PRECACHE_ASSET_EXTENSIONS = ['.js', '.css', '.woff2', '.png', '.svg', '.webp', '.jpg', '.ico'];

export function collectRouteChunks(outDir) {
  try {
    return readdirSync(join(outDir, 'assets'))
      .filter((name) => PRECACHE_ASSET_EXTENSIONS.some((ext) => name.endsWith(ext)))
      .sort()
      .map((name) => '/assets/' + name);
  } catch {
    return []; // каталога assets нет — работаем без чанков маршрутов
  }
}

/** Картинки из public/ копируются в dist как есть (без хэша) и раньше не попадали в precache. */
const PUBLIC_IMAGE_EXTENSIONS = ['.webp', '.png', '.svg', '.jpg', '.ico'];

/**
 * k1729: офлайн-перезагрузка /trips падала с net::ERR_FAILED на /img/*.webp —
 * статичные картинки public/ не были в манифесте. Кладём их в тот же поштучный
 * precache (allSettled переживёт отсутствующий файл).
 */
export function collectPublicImages(outDir) {
  try {
    return readdirSync(join(outDir, 'img'))
      .filter((name) => PUBLIC_IMAGE_EXTENSIONS.some((ext) => name.endsWith(ext)))
      .sort()
      .map((name) => '/img/' + name);
  } catch {
    return []; // каталога нет — работаем без картинок public/
  }
}

export function writePrecacheManifest(outDir) {
  const indexHtml = readFileSync(join(outDir, 'index.html'), 'utf8');
  const urls = sanitizePrecacheList([
    ...buildPrecacheList(indexHtml),
    ...collectRouteChunks(outDir),
    ...collectPublicImages(outDir),
  ]);
  const file = join(outDir, PRECACHE_MANIFEST_FILE);
  writeFileSync(
    file,
    JSON.stringify({ generatedAt: new Date().toISOString(), urls }, null, 2) + '\n',
    'utf8',
  );
  return { file, urls };
}

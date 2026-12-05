/**
 * Декларация типов для `precacheManifest.js` (генератор dist/precache-manifest.json,
 * запускается из vite.config.js в closeBundle).
 */

/** Ленивые чанки маршрутов из `<outDir>/assets/*.js` (в index.html их нет). */
export function collectRouteChunks(outDir: string): string[];

/** Записать `<outDir>/precache-manifest.json` из собранного index.html. */
export function writePrecacheManifest(outDir: string): { file: string; urls: string[] };

/** Имя файла манифеста в корне сборки. */
export const PRECACHE_MANIFEST_FILE: string;

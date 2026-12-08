import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import { visualizer } from "rollup-plugin-visualizer";
import { fileURLToPath } from "node:url";


import { writePrecacheManifest } from "./src/pwa/precacheManifest.js";
import { CSP_CONNECT_SRC_PLACEHOLDER, cspConnectSrcFromEnv } from "./scripts/csp-shared.mjs";

/**
 * Fix-10 (п.4): index.html ссылается на /provisions/design-pack/tokens.css —
 * единственный источник правды токенов темы (DESIGN_MIGRATION 0.1). Vite в
 * прод-сборке копирует в dist только public/, поэтому на деплое (Vercel)
 * tokens.css отдавал 404 и ВСЯ тема (цвета/отступы/радиусы/шрифты) падала
 * в дефолты — сайт выглядел «странно». В dev проблема не видна: vite отдаёт
 * файлы корня проекта как есть.
 *
 * Плагин копирует в dist (emitFile — без дублирования в репозитории,
 * design-pack остаётся единственным источником):
 *  - provisions/design-pack/tokens.css → dist/provisions/design-pack/tokens.css
 *  - provisions/design-pack/og/og-cover.png → dist/og-cover.png (OG-карточка, Fix-10 п.5)
 */
/** @type {import("vite").Plugin} */
function copyDesignPackAssets() {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)));
  return {
    name: "copy-design-pack-assets",
    /** @type {import("vite").Plugin["apply"]} */ apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "provisions/design-pack/tokens.css",
        source: read("./provisions/design-pack/tokens.css"),
      });
      this.emitFile({
        type: "asset",
        fileName: "og-cover.png",
        source: read("./provisions/design-pack/og/og-cover.png"),
      });
      // Fix-11: boot-лоадер index.html ссылается на парус design-pack напрямую
      this.emitFile({
        type: "asset",
        fileName: "provisions/design-pack/assets/preloader.svg",
        source: read("./provisions/design-pack/assets/preloader.svg"),
      });
    },
  };
}

/**
 * BL-28: PWA-манифест и service worker лежат в src/pwa/ (рядом с кодом приложения —
 * единственный источник правды). Vite копирует в dist только public/, поэтому:
 *  - build  → файлы отдаются плагином в корень dist (manifest.json, sw.js);
 *  - dev    → middleware, иначе /manifest.json даёт 404 и «Добавить на главный экран»
 *             локально не проверяется.
 * sw.js обязан жить в корне сайта: его scope = каталог файла (иначе он не управляет /).
 *
 * Задача 05.12.2026 («офлайн-перезагрузка любой страницы»): логика воркера
 * вынесена в src/pwa/swStrategies.js и src/pwa/swCacheRules.js — ОДИН источник
 * правды, покрытый юнит-тестами. Воркер остаётся классическим (не module):
 *  - разметка — src/pwa/sw.js с маркерами ###PWA_FACTORY_START/END###; сборка
 *    подставляет между ними esbuild-IIFE из модулей правил и стратегий. Это
 *    ОБЯЗАТЕЛЬНО: любой import/export в классическом воркере даёт
 *    «ServiceWorker script evaluation failed» (проверено в Chromium), и офлайн
 *    мёртв целиком;
 *  - манифест precache (dist/precache-manifest.json) пишется в closeBundle из
 *    СОБРАННОГО index.html: точные хэши чанка, CSS, шрифтов.
 */
function readSource(rel) {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}

//
// Воркер — классический скрипт: ни import, ни export (иначе «ServiceWorker
// script evaluation failed»), а воркер-коде нельзя тянуть import из swStrategies.
// Поэтому стратегии встраиваются ТЕКСТОМ исходника (swStrategies.js не имеет ни
// import, ни export-списка — это покрыто тестом), а правила передаются
// литералом из swCacheRules.js (namespace import — законен здесь, в scope
// конфига). Один и тот же код при этом исполняют и воркер, и тесты.
//

const FACTORY_START = "// ###PWA_FACTORY_START###";
const FACTORY_END = "// ###PWA_FACTORY_END###";

/**
 * Исходник как классический скрипт: снимается только `export ` перед объявлением.
 * Ни import, ни export-списков в канонических файлах нет — это стережёт
 * `src/pwa/workerSyntax.test.ts`, иначе воркер падает на этапе оценки.
 */
function inlineModule(rel) {
  return readSource(rel).replace(/^export\s+(const|function|let|var|class|async)\s/gm, "$1 ");
}

/** Тело service worker (dist/sw.js / dev-middleware): разметка + собранная фабрика. */
async function renderServiceWorker() {
  const template = readSource("./src/pwa/sw.js");
  // Маркer — целая строка с комментарием: так str.find не зацепит упоминание
  // маркера внутри текста шапки файла.
  const markerStart = /^\/\* ###PWA_FACTORY_START### \*\/$/m;
  const markerEnd = /^\/\* ###PWA_FACTORY_END### \*\/$/m;
  if (!markerStart.test(template) || !markerEnd.test(template)) {
    throw new Error("src/pwa/sw.js: нет маркеров ###PWA_FACTORY_START/END###");
  }
  const start = template.search(markerStart);
  const end = template.search(markerEnd);
  const lineStart = template.lastIndexOf("\n", start) + 1;
  const inline = [
    FACTORY_START,
    "// Сгенерировано vite.config.js (pwa-assets): стратегии — исходник",
    "// src/pwa/swStrategies.js и src/pwa/swCacheRules.js (единственный источник правды).",
    "(function () {",
    inlineModule("./src/pwa/swCacheRules.js"),
    inlineModule("./src/pwa/swStrategies.js"),
    // Воркер дальше обращается к одному namespace: правила + стратегии.
    "globalThis.STRATEGIES = createPwaSwStrategies(swCacheRules);",
  ];
  inline.push("})();");
  // Маркер занимает целую строку: заменяем её вместе с переводом строки.
  const body = inline;
  const tail = FACTORY_END;
  return (
    template.slice(0, lineStart) +
    body.join("\n") + "\n" +
    tail + "\n" +
    template.slice(template.indexOf("\n", end) + 1)
  );
}

function pwaAssets() {
  const files = () => ({ "manifest.json": readSource("./src/pwa/manifest.json") });
  return {
    name: "pwa-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || "").split("?")[0];
        if (pathname !== "/manifest.json" && pathname !== "/sw.js") return next();
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        if (pathname === "/sw.js") {
          renderServiceWorker()
            .then((code) => {
              res.setHeader("Content-Type", "text/javascript; charset=utf-8");
              res.setHeader("Cache-Control", "no-cache");
              res.end(code);
            })
            .catch((error) => {
              res.statusCode = 500;
              res.end(String(error));
            });
          return;
        }
        res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(files()["manifest.json"]);
      });
    },
    // Задача 05.12.2026: РОВНО ОДИН generateBundle на плагин. Второй хук с тем же
    // именем (раньшеPlugin держал два: {order:"post", handler} для манифеста и
    // async-функцию для sw.js/манифеста PWA) в Vite 8 молча перекрывает первый —
    // dist/precache-manifest.json не создавался вовсе, воркер ставился с
    // фиксированным списком без главного чанка и CSS, и офлайн-перезагрузка любой
    // не открытой ранее страницы упиралась в boot-лоадер.
    async generateBundle() {
      for (const [fileName, source] of Object.entries(files())) {
        this.emitFile({ type: "asset", fileName, source });
      }
      this.emitFile({ type: "asset", fileName: "sw.js", source: await renderServiceWorker() });
      // Те же модули рядом с sw.js — для отладки в dist (воркер их не грузит).
      this.emitFile({
        type: "asset",
        fileName: "pwa/swStrategies.js",
        source: readSource("./src/pwa/swStrategies.js"),
      });
      this.emitFile({
        type: "asset",
        fileName: "pwa/swCacheRules.js",
        source: readSource("./src/pwa/swCacheRules.js"),
      });
    },
    // Манифест precache — в writeBundle: к этому моменту index.html записан на
    // диск. В closeBundle ПЕРВОГО (клиентского) окружения этого файла ещё нет.
    writeBundle() {
      if (this.meta?.watch) return;
      writePrecacheManifest(fileURLToPath(new URL("./dist/", import.meta.url)));
    },
  };
}

/**
 * k761: единый источник `connect-src`. index.html содержит плейсхолдер
 * __CSP_CONNECT_SRC__; при dev/сборке он заменяется значением CSP_CONNECT_SRC
 * (по умолчанию — прод-дефолт Render/Vercel из scripts/csp-shared.mjs).
 *
 * Fix 04.12.2026 (вход на устройстве): если VITE_API_URL — абсолютный URL
 * (локальный стенд/эмулятор), его origin дописывается в connect-src, иначе
 * запросы к API блокируются CSP.
 */
function cspConnectSrc() {
  return {
    name: "csp-connect-src",
    transformIndexHtml(html) {
      let out = html.replaceAll(CSP_CONNECT_SRC_PLACEHOLDER, cspConnectSrcFromEnv());
      const apiUrl = process.env.VITE_API_URL;
      if (apiUrl && /^https?:\/\//.test(apiUrl)) {
        const origin = new URL(apiUrl).origin;
        out = out.replace(
          /(connect-src [^;]*)/,
          (match) => (match.includes(origin) ? match : `${match} ${origin}`),
        );
      }
      return out;
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), copyDesignPackAssets(), pwaAssets(), cspConnectSrc(), visualizer({ filename: "dist/stats.html", open: false, gzipSize: true, brotliSize: true })],
  build: {
    rollupOptions: {
      output: {
        /**
         * k763: react-datepicker + date-fns грузятся лениво (dynamic import в
         * DatePicker), поэтому manual-чанк «datepicker» убран — Rollup сам
         * выделяет их в отдельный чанк DatePickerLibrary. React/react-dom —
         * отдельный initial-чанк: иначе как зависимости библиотеки они попадали
         * в её ленивый чанк и статически подтягивались на первом экране.
         */
        manualChunks(id) {
          // k763: react-datepicker + date-fns больше не выделяются в manual-чанк:
          // библиотека грузится динамическим import (DatePickerLibrary) и Rollup
          // сам делает её ленивый чанк. React/react-dom — общий initial-чанк,
          // иначе они как зависимости библиотеки попадали в её чанк.
          if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return "react";
          }
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    // Dev-прокси (04.12.2026): CSP в index.html разрешает `connect-src 'self'`,
    // поэтому прямой fetch с dev-сервера на :3000 блокируется — вход через
    // http://localhost:5173 не работал вовсе (всегда экран логина). Прокси
    // /api -> nginx :3000 держит запросы same-origin. Без запущенного стека
    // (docker compose up) dev-сервер просто отдаст 502 на /api.
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
    },
    hmr: {
      port: 5173,
    },
    // Vite 6 по умолчанию отвечает «Blocked request. This host is not allowed» на
    // запросы с чужим Host (защита от DNS-rebinding). При работе за обратным прокси
    // (контейнер-песочница, домен превью заранее неизвестен) хост разрешается явно —
    // только при VITE_ALLOW_ANY_HOST=true, локально поведение прежнее.
    ...(process.env.VITE_ALLOW_ANY_HOST === "true" ? { allowedHosts: true } : {}),
  },
});

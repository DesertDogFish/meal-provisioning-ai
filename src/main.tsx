import React from "react";
import ReactDOM from "react-dom/client";

// design-pack: tokens.css подключается ПЕРВЫМ (единственный источник правды токенов),
// затем приложение переопределяет/дополняет их алиасами совместимости.
import "../provisions/design-pack/tokens.css";
import "./index.css";
import { initTheme } from "./theme";
import App from "./App.tsx";
import { installServiceWorker } from "./pwa/registerServiceWorker";
import { mockModeAllowed, storedModePreference } from "./api/modeResolver";

// data-theme на <html> до первой отрисовки — без вспышки неверной темы (п.1 DESIGN_MIGRATION).
initTheme();

/**
 * k1645: mock-состояние (отметки «куплено», чеки, утверждения, каталог) живёт в
 * IndexedDB. Гидратация выполняется ДО `render()`: иначе первый кадр рисуется по
 * демо-сиду и через десятки миллисекунд подменяется сохранённым состоянием —
 * видимое мигание «ничего не заполнено».
 *
 * Почему динамический импорт: прод-сборка без `VITE_ENABLE_MOCK=true` не должна
 * тянуть mock-слой. Проверка записана СТАТИЧЕСКИМИ `import.meta.env.*` прямо в
 * `bootstrap` (как мёртвая ветка в `ApiClient`), чтобы rollup выбросил импорт из
 * артефакта: вынесенная в функцию проверка не инлайнится и чанк попадал бы в dist.
 */
function renderApp(): void {
  ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
}

async function bootstrap(): Promise<void> {
  if (import.meta.env.PROD && import.meta.env.VITE_ENABLE_MOCK !== "true") {
    renderApp();
    return;
  }
  if (!mockModeAllowed() || storedModePreference() === "real") {
    renderApp();
    return;
  }
  const { hydrateMockState } = await import("./api/mockPersistence");
  await hydrateMockState();
  renderApp();
}

void bootstrap().catch((error) => {
  // Сбой персиста не должен оставлять пустой экран: рисуем по демо-сиду.
  console.warn("[main] гидратация mock-состояния не удалась, стартую с демо-сида", error);
  renderApp();
});

// BL-28: PWA. Регистрируем service worker только в прод-сборке — в dev он кэшировал
// бы HMR-модули и «залипал» на старых чанках. Файл отдаёт плагин pwa-assets
// (src/pwa/sw.js → /sw.js при build), логика ретрая/обновления —
// src/pwa/registerServiceWorker.ts (там же её тест). Ошибки регистрации не ломают
// приложение: PWA — улучшение, а не обязательный слой.
installServiceWorker();

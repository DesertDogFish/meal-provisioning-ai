import { defineConfig, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Имя пакета: оно же id фабрики в __ModuleLoader__ (module-loader сверяет id с package.json). */
const CLIENT_ID = '@local/dsh-orchestrator';

/** Модули, которые даёт браузерная таблица DSH: в бандл не входят, берутся через require. */
const CLIENT_EXTERNALS = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'];

/** Вставка CSS внутрь фабрики: у плагина один client.js, отдельного <link> нет. */
function injectStyle(css: string): string {
  return '(function () { var style = document.createElement(\'style\'); '
    + 'style.setAttribute(\'data-dsh-plugin\', ' + JSON.stringify(CLIENT_ID) + '); '
    + 'style.textContent = ' + JSON.stringify(css) + '; document.head.appendChild(style); })();';
}

/**
 * Формат загрузчика DSH: window.__ModuleLoader__.load({ id, factory(require) }).
 * Ожидаемый экспорт фабрики - cordis-плагин панели (default export dsh-entry).
 */
function dshModuleLoader(): Plugin {
  return {
    name: 'dsh-module-loader',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const css: string[] = [];
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type === 'asset' && fileName.endsWith('.css')) {
          css.push(String(output.source));
          delete bundle[fileName];
        }
      }
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk' || !output.isEntry) continue;
        output.code = [
          'window.__ModuleLoader__.load({',
          '  id: ' + JSON.stringify(CLIENT_ID) + ',',
          '  factory(require) {',
          '    var module = { exports: {} };',
          '    var exports = module.exports;',
          css.length ? '    ' + injectStyle(css.join('\n')) : '',
          output.code.split('\n').map((line) => '    ' + line).join('\n'),
          '    return module.exports.default ?? module.exports;',
          '  },',
          '});',
          '',
        ].filter((line) => line !== '').join('\n');
      }
    },
  };
}

/** Обычное приложение в браузере: npm run dev / npm run build. */
const appConfig: UserConfig = {
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
};

/** Клиент DSH: npm run build:client -> dsh-orchestrator/client.js. */
const clientConfig: UserConfig = {
  plugins: [react(), dshModuleLoader()],
  build: {
    outDir: '../../dsh-orchestrator',
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: 'src/dsh-entry.tsx',
      formats: ['cjs'],
      fileName: () => 'client.js',
    },
    rolldownOptions: {
      external: CLIENT_EXTERNALS,
      output: { codeSplitting: false, exports: 'named' },
    },
  },
};

export default defineConfig(({ mode }) => (mode === 'client' ? clientConfig : appConfig));

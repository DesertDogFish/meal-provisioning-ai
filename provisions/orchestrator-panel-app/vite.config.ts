import { defineConfig, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Имя пакета: оно же id фабрики в __ModuleLoader__ (module-loader сверяет id с package.json). */
const CLIENT_ID = '@local/dsh-orchestrator';

/** Модули, которые даёт браузерная таблица DSH: в бандл не входят, берутся через require. */
const CLIENT_EXTERNALS = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'];

/** Контейнер панели: тот же класс рендерит ThemeProvider; внутри него действуют стили макета. */
const PANEL_ROOT = '.orch-panel-root';

/** Ат-правила, внутри которых стилевые правила скоупятся рекурсивно. */
const GROUP_AT_RULES = new Set(['media', 'supports', 'layer', 'container', 'scope', 'document']);

/** Конец строкового литерала в позиции start. */
function skipString(css: string, start: number): number {
  const quote = css[start];
  for (let i = start + 1; i < css.length; i += 1) {
    if (css[i] === '\\') i += 1;
    else if (css[i] === quote) return i + 1;
  }
  return css.length;
}

/** Конец комментария в позиции start. */
function skipComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end < 0 ? css.length : end + 2;
}

/** Индекс закрывающей скобки блока, открытого в open: строки, комментарии и вложенные блоки учитываются. */
function blockEnd(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    const char = css[i];
    if (char === '"' || char === "'") i = skipString(css, i) - 1;
    else if (char === '/' && css[i + 1] === '*') i = skipComment(css, i) - 1;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return css.length - 1;
}

/** Делит список селекторов по запятым верхнего уровня (:is(...) и [attr=","] не делятся). */
function splitSelectorList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const char = list[i];
    if (char === '"' || char === "'") i = skipString(list, i) - 1;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts;
}

/** Глобальные селекторы макета -> контейнер панели: body/:root -> :scope, [data-theme] -> :scope[data-theme]. */
function scopeSelector(selector: string): string {
  return selector
    .replace(/:root/g, ':scope')
    .replace(/(^|[^-\w.#])(html|body)(?![-\w])/g, '$1:scope')
    .replace(/^(\s*)\[data-theme/g, '$1:scope[data-theme');
}

/** Скоупит список селекторов и убирает дубли после замены (html,body -> :scope,:scope). */
function scopeSelectorList(list: string): string {
  const scoped = splitSelectorList(list).map((part) => scopeSelector(part.trim()));
  return [...new Set(scoped)].join(',');
}

/** Переписывает селекторы стилевых правил, не заходя в @keyframes/@font-face и прочие нестилевые блоки. */
function scopeRules(css: string): string {
  let out = '';
  let prelude = '';
  let i = 0;
  while (i < css.length) {
    const char = css[i];
    if (char === '"' || char === "'") {
      const end = skipString(css, i);
      prelude += css.slice(i, end);
      i = end;
    } else if (char === '/' && css[i + 1] === '*') {
      const end = skipComment(css, i);
      prelude += css.slice(i, end);
      i = end;
    } else if (char === ';') {
      out += prelude + ';';
      prelude = '';
      i += 1;
    } else if (char === '}') {
      prelude = '';
      i += 1;
    } else if (char === '{') {
      const end = blockEnd(css, i);
      const body = css.slice(i + 1, end);
      const head = prelude.trim();
      prelude = '';
      if (head.startsWith('@')) {
        const name = (head.match(/^@([\w-]+)/)?.[1] ?? '').toLowerCase();
        out += head + '{' + (GROUP_AT_RULES.has(name) ? scopeRules(body) : body) + '}';
      } else {
        out += scopeSelectorList(head) + '{' + body + '}';
      }
      i = end + 1;
    } else {
      prelude += char;
      i += 1;
    }
  }
  return out + prelude;
}

/** Стили макета действуют только внутри контейнера панели, а не на весь DSH UI. */
function scopePanelCss(css: string): string {
  return '@scope (' + PANEL_ROOT + '){' + scopeRules(css) + '}';
}

/** Вставка CSS внутрь фабрики: у плагина один client.js, отдельного <link> нет. */
function injectStyle(css: string): string {
  return '(function () { var style = document.createElement(\'style\'); '
    + 'style.setAttribute(\'data-dsh-plugin\', ' + JSON.stringify(CLIENT_ID) + '); '
    + 'style.textContent = ' + JSON.stringify(scopePanelCss(css)) + '; document.head.appendChild(style); })();';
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

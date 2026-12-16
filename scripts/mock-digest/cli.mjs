/**
 * k4008: CLI mock-digest — разбор отрендеренного макета design-lab в компактный дайджест.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '../..');
const MAP_FILE = path.join(REPO, 'scripts/parity/selector-map.json');

export const USAGE = [
  'node scripts/mock-digest.mjs --screen <slug> | --mock <file>',
  '  [--width 390|1440] [--theme dark|light] [--stage <стадия>]',
  '  [--out tmp/mock-digest/<slug>/] [--shots] [--json] [--no-skeleton]',
  '',
  '--screen берёт mock/width/stage из scripts/parity/selector-map.json;',
  '--mock открывает произвольный макет из provisions/design-lab или путь к файлу.',
].join('\n');

const readMap = () => {
  try { return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')); } catch { return { screens: {} }; }
};

/** Разбор аргументов и резолв экрана/макета. */
export function parseArgs(argv) {
  const opt = (name, def) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
  };
  const flag = (name) => argv.includes('--' + name);
  if (flag('help') || argv.includes('-h')) return { help: true };
  if (!argv.length) throw new Error('нужен --screen <slug> или --mock <file>');
  const screen = opt('screen', null);
  const mockArg = opt('mock', null);
  if (!screen && !mockArg) throw new Error('нужен --screen <slug> или --mock <file>');
  const map = readMap();
  let cfg = {};
  let slug;
  let mockFile;
  if (screen) {
    cfg = (map.screens || {})[screen];
    if (!cfg || !cfg.mock) {
      // алиас по имени макета: --screen m-settings → экран settings-m (mock m-settings.html)
      const wanted = screen.replace(/\.html?$/i, '') + '.html';
      const hit = Object.entries(map.screens || {}).find(([, c]) => c && c.mock === wanted);
      if (hit) { cfg = hit[1]; slug = screen; } else throw new Error('экран ' + screen + ' не описан в selector-map.json');
    } else {
      slug = screen;
    }
    mockFile = path.join(REPO, 'provisions/design-lab', cfg.mock);
  } else {
    slug = opt('slug', path.basename(mockArg).replace(/\.html?$/i, ''));
    mockFile = path.isAbsolute(mockArg) ? mockArg : path.resolve(process.cwd(), mockArg);
    if (!fs.existsSync(mockFile)) {
      const alt = path.join(REPO, 'provisions/design-lab', mockArg);
      if (fs.existsSync(alt)) mockFile = alt;
    }
  }
  if (!fs.existsSync(mockFile)) throw new Error('нет файла макета: ' + mockFile);
  const widthRaw = opt('width', cfg.width || (path.basename(mockFile).startsWith('m-') ? 390 : 1440));
  const width = Number(widthRaw);
  if (!Number.isFinite(width) || width < 320 || width > 2560) throw new Error('--width вне диапазона 320..2560');
  const theme = opt('theme', null);
  if (theme && !['light', 'dark'].includes(theme)) throw new Error('--theme только light|dark');
  const stage = opt('stage', cfg.stage || null);
  const out = opt('out', path.join('tmp', 'mock-digest', slug));
  return {
    help: false,
    screen,
    slug,
    mockFile,
    mockName: path.relative(path.join(REPO, 'provisions/design-lab'), mockFile).replace(/\\/g, '/'),
    width,
    theme,
    stage,
    outDir: path.resolve(process.cwd(), out),
    shots: flag('shots'),
    json: flag('json'),
    noSkeleton: flag('no-skeleton'),
  };
}

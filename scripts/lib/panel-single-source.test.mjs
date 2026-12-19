// k5885: у панели оркестратора один живой источник кода — dsh-orchestrator/client-src -> client.js.
// provisions/orchestrator-panel-app — макет-эталон дизайна: клиент не собирает, своего входа DSH не имеет.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const BUNDLE = path.join(ROOT, 'dsh-orchestrator');
const MOCK = path.join(ROOT, 'provisions', 'orchestrator-panel-app');
const read = (file) => fs.readFileSync(file, 'utf8');
const readJson = (file) => JSON.parse(read(file));

describe('k5885: один источник кода панели', () => {
  it('client.js собирается из client-src (entry.jsx -> client.js)', () => {
    const script = readJson(path.join(BUNDLE, 'package.json')).scripts['build:client'];
    expect(script).toContain('client-src/entry.jsx');
    expect(script).toContain('--outfile=client.js');
    expect(fs.existsSync(path.join(BUNDLE, 'client-src', 'entry.jsx'))).toBe(true);
    expect(fs.existsSync(path.join(BUNDLE, 'client-src', 'shell.jsx'))).toBe(true);
  });

  it('макет-эталон не собирает client.js и не держит вход для DSH', () => {
    const pkg = readJson(path.join(MOCK, 'package.json'));
    expect(pkg.scripts['build:client']).toBeUndefined();
    expect(Object.values(pkg.scripts).join(' ')).not.toContain('dsh-orchestrator');
    const vite = read(path.join(MOCK, 'vite.config.ts'))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(vite).not.toContain('dsh-orchestrator');
    expect(vite).not.toContain('client.js');
    expect(vite).not.toContain('dsh-entry');
    expect(vite).not.toMatch(/\boutDir\b/);
    expect(vite).not.toMatch(/\bbuild\s*:/);
    expect(fs.existsSync(path.join(MOCK, 'src', 'dsh-entry.tsx'))).toBe(false);
  });

  it('README макета помечает его эталоном и указывает живой источник', () => {
    const readme = read(path.join(MOCK, 'README.md'));
    expect(readme).toMatch(/макет-эталон/i);
    expect(readme).toContain('dsh-orchestrator/client-src');
    expect(readme).toContain('dsh-orchestrator/client.js');
  });

  it('ни один другой package.json в репозитории не пересобирает dsh-orchestrator/client.js', () => {
    const offenders = [];
    const skip = new Set(['node_modules', '.git', '.worktrees', 'dist', 'tmp', 'coverage', 'target']);
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { walk(full); continue; }
        if (entry.name !== 'package.json') continue;
        const rel = path.relative(ROOT, full).replace(/\\/g, '/');
        if (rel === 'dsh-orchestrator/package.json') continue;
        const scripts = JSON.parse(read(full)).scripts ?? {};
        for (const [name, cmd] of Object.entries(scripts)) {
          if (String(cmd).includes('client.js') && String(cmd).includes('dsh-orchestrator')) {
            offenders.push(rel + '#' + name);
          }
        }
      }
    };
    walk(ROOT);
    expect(offenders).toEqual([]);
  });
});

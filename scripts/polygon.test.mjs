import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('./polygon.mjs', import.meta.url));
// Порт 1 на loopback: слушать его никто не может, поэтому соединение отвергается сразу.
const DEAD_API = 'http://127.0.0.1:1/api/v1';

/** Прогон CLI отдельным процессом: код выхода и потоки, как их видит агент. */
function run(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (e) {
    return { code: e.status, stdout: String(e.stdout || ''), stderr: String(e.stderr || '') };
  }
}

describe('polygon CLI: проверка без живого бэкенда', () => {
  it('--mock проверяет инвариант без сети и печатает число расхождений', () => {
    const r = run(['--mock'], { POLYGON_API: DEAD_API });
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/mock-режим/);
    expect(r.stdout).toMatch(/расхождений 0/);
    expect(r.stdout).toMatch(/эталон: ДА/);
  });

  it('POLYGON_MODE=mock - то же, что --mock', () => {
    const r = run([], { POLYGON_MODE: 'mock', POLYGON_API: DEAD_API });
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/эталон: ДА/);
  });

  it('--reset в mock-режиме отказывает', () => {
    const r = run(['--mock', '--reset']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--reset в mock-режиме/);
  });

  it('без стенда: «стенд не поднят», код 2, без стектрейса', () => {
    const r = run([], { POLYGON_API: DEAD_API });
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/стенд не поднят/);
    expect(r.stderr).toMatch(/node scripts\/backend\.mjs up/);
    expect(r.stderr).not.toMatch(/\n\s+at /);
  });
});

import { describe, expect, it } from 'vitest';

import { BACKEND_LOG, DEMO_CREDS, FRONT_URL, renderEnvironmentBlock } from './brief-env.mjs';

describe('brief-env: блок «Окружение»', () => {
  it('по умолчанию несёт стенд, фронт, лог, креды и готовые команды', () => {
    const block = renderEnvironmentBlock({ stand: 'поднят (pid 1, API отвечает)' });
    expect(block).toMatch(/## Окружение/);
    expect(block).toContain('стенд :8080: поднят (pid 1, API отвечает)');
    expect(block).toContain(FRONT_URL);
    expect(block).toContain(BACKEND_LOG);
    expect(block).toContain('tail -n 40 ' + BACKEND_LOG);
    expect(block).toContain('ADMIN_PASSWORD');
    expect(block).toContain('node scripts/backend.mjs status | up | wait | doctor | ensure');
    expect(block).toContain('node scripts/polygon.mjs --reset');
    expect(block).toContain('node scripts/parity/full-diff.mjs --screen <slug>');
  });

  it('status попадает отдельной строкой, пустой - не добавляет мусора', () => {
    const withStatus = renderEnvironmentBlock({ stand: 'НЕ поднят', standStatus: 'порт 8080: не слушает' });
    expect(withStatus).toMatch(/стенд :8080: НЕ поднят\n {2}status: порт 8080: не слушает/);
    const noStatus = renderEnvironmentBlock({ stand: 'НЕ поднят' });
    expect(noStatus).not.toMatch(/status:/);
  });

  it('креды и адреса переопределяются, а не хардкодятся', () => {
    const block = renderEnvironmentBlock({ stand: 'x', frontUrl: 'http://localhost:4319', logPath: 'tmp/other.log', creds: ['a@b / c'] });
    expect(block).toContain('http://localhost:4319');
    expect(block).toContain('tmp/other.log');
    expect(block).toContain('a@b / c');
    expect(block).not.toContain(DEMO_CREDS[0]);
  });
});

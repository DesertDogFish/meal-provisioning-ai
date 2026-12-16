import { describe, expect, it } from 'vitest';

import { BACKEND_LOG, DEMO_CREDS, FRONT_URL, MODE_PRESETS, parseModes, parseModeTokens, renderEnvironmentBlock, renderModeBlock } from './brief-env.mjs';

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

  it('готовность фронта - вердикт пробы, а не подразумеваемая готовность', () => {
    const down = renderEnvironmentBlock({ stand: 'x', front: 'не поднят: подними сам (npm run dev) или проверь стенд (порт 5173 не слушает)' });
    expect(down).toContain('фронт: ' + FRONT_URL);
    expect(down).toMatch(/фронт:[^\n]*не поднят/);
    const up = renderEnvironmentBlock({ stand: 'x', front: 'готов (порт 5173 слушает)' });
    expect(up).toMatch(/фронт:[^\n]*готов \(порт 5173 слушает\)/);
    expect(renderEnvironmentBlock({ stand: 'x' })).toContain('не проверено');
  });

  it('режимы среза: дефолт code, список сохраняет порядок, дубли убираются', () => {
    expect(parseModes()).toEqual({ modes: ['code'], unknown: [] });
    expect(parseModes('code,tests,checks').modes).toEqual(['code', 'tests', 'checks']);
    expect(parseModes('code,code,fix').modes).toEqual(['code', 'fix']);
    expect(parseModes('fix,code').modes).toEqual(['fix', 'code']);
  });

  it('пресеты раскрываются на месте: full, audit, port, review', () => {
    expect(parseModes('full').modes).toEqual(MODE_PRESETS.full);
    expect(parseModes('audit').modes).toEqual(['research', 'checks']);
    expect(parseModes('port').modes).toEqual(['parity', 'code', 'tests', 'checks']);
    expect(parseModes('review').modes).toEqual(['review', 'checks']);
  });

  it('parseModeTokens не подставляет code: неизвестный токен остаётся неизвестным', () => {
    expect(parseModeTokens('research,teleport')).toEqual({ modes: ['research'], unknown: ['teleport'] });
    expect(parseModeTokens('full').modes).toEqual(MODE_PRESETS.full);
    expect(parseModes('teleport,research').modes).toEqual(['code', 'research']);
  });

  it('неизвестный токен не теряется: предупреждение в блоке и учёт как code', () => {
    const r = parseModes('research,teleport');
    expect(r.modes).toEqual(['research', 'code']);
    expect(r.unknown).toEqual(['teleport']);
    const block = renderModeBlock('research,teleport');
    expect(block).toMatch(/ВНИМАНИЕ: неизвестный режим teleport/);
    expect(block).toMatch(/code: кодит/);
  });

  it('блок режимов идёт в порядке списка и описывает каждый режим', () => {
    const block = renderModeBlock('checks,plan');
    expect(block.indexOf('checks:')).toBeLessThan(block.indexOf('plan:'));
    expect(block).toMatch(/чекс|проверяет/);
  });

  it('креды и адреса переопределяются, а не хардкодятся', () => {
    const block = renderEnvironmentBlock({ stand: 'x', frontUrl: 'http://localhost:4319', logPath: 'tmp/other.log', creds: ['a@b / c'] });
    expect(block).toContain('http://localhost:4319');
    expect(block).toContain('tmp/other.log');
    expect(block).toContain('a@b / c');
    expect(block).not.toContain(DEMO_CREDS[0]);
  });
});

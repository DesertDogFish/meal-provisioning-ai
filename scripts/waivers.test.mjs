// process-14.12: штатный инструмент вайверов — схема, продление, снятие, CLI на мини-проекте.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  addWaiver, parseWaivers, renewWaiver, resolveWaiver, serializeWaivers, validateWaiver, waiverStatus,
} from '../dsh-orchestrator/lib/process/waivers-edit.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';

const TODAY = '2026-12-14';
const REC = { rule: 'гипотезы', id: 'H68', reason: 'дубль H69', owner: 'lead', until: '2026-12-28' };
let dir = null;

afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function makeProject() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waivers-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  copyScriptsFixture(dir, ['waivers.mjs']);
  fs.writeFileSync(path.join(dir, 'tasks', 'waivers.jsonl'), JSON.stringify(REC) + '\n', 'utf8');
  return dir;
}

function cli(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/waivers.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('waivers: чистые операции', () => {
  it('валидация: схема, формат даты и прошлое', () => {
    expect(validateWaiver(REC, { today: TODAY })).toEqual([]);
    expect(validateWaiver({ ...REC, reason: '' }, { today: TODAY }).join(' ')).toMatch(/нужно поле reason/);
    expect(validateWaiver({ ...REC, until: '28.12.2026' }, { today: TODAY }).join(' ')).toMatch(/YYYY-MM-DD/);
    expect(validateWaiver({ ...REC, until: '2026-12-01' }, { today: TODAY }).join(' ')).toMatch(/в прошлом/);
  });

  it('add не дублирует ключ, renew не сокращает срок, resolve удаляет', () => {
    const added = addWaiver([], REC);
    expect(added.ok).toBe(true);
    expect(addWaiver(added.records, REC).ok).toBe(false);
    const renewed = renewWaiver(added.records, 'гипотезы:H68', { until: '2027-01-31', reason: 'ещё нужен срок' });
    expect(renewed.ok).toBe(true);
    expect(renewed.entry.until).toBe('2027-01-31');
    expect(renewed.entry.reason).toBe('ещё нужен срок');
    expect(renewWaiver(added.records, 'гипотезы:H68', { until: '2026-12-20' }).ok).toBe(false);
    expect(renewWaiver(added.records, 'гипотезы:H99', { until: '2027-01-31' }).ok).toBe(false);
    const resolved = resolveWaiver(renewed.records, 'гипотезы:H68');
    expect(resolved.ok).toBe(true);
    expect(resolved.records).toEqual([]);
  });

  it('сериализация — снова валидный JSONL; статусы по сроку', () => {
    const text = serializeWaivers([REC, { ...REC, id: 'H69', until: '2027-01-31' }]);
    expect(parseWaivers(text).records).toHaveLength(2);
    expect(parseWaivers('мусор\n' + text).invalid[0].line).toBe(1);
    const soon = waiverStatus([REC, { ...REC, id: 'H69', until: '2027-01-31' }], { today: '2026-12-14', days: 14 });
    expect(soon.find((x) => x.id === 'H68').status).toBe('expiring');
    expect(soon.find((x) => x.id === 'H69').status).toBe('active');
    const later = waiverStatus([REC], { today: '2026-12-29', days: 14 });
    expect(later[0].status).toBe('expired');
  });
});

describe('waivers.mjs: CLI', () => {
  it('list --json отдаёт статусы; renew и resolve пишут файл', () => {
    makeProject();
    const list = cli(['list', '--json']);
    expect(list.code).toBe(0);
    const j = JSON.parse(list.out);
    expect(j.total).toBe(1);
    expect(j.waivers[0].id).toBe('H68');

    const renew = cli(['renew', 'гипотезы:H68', '--until', '2027-01-31', '--reason', 'продлено владельцем']);
    expect(renew.code).toBe(0);
    expect(renew.out).toMatch(/продлено/);
    expect(parseWaivers(fs.readFileSync(path.join(dir, 'tasks', 'waivers.jsonl'), 'utf8')).records[0].until).toBe('2027-01-31');

    const add = cli(['add', '--rule', 'доска', '--id', 'k1', '--reason', 'старая карточка', '--owner', 'lead', '--until', '2027-01-31']);
    expect(add.code).toBe(0);
    expect(parseWaivers(fs.readFileSync(path.join(dir, 'tasks', 'waivers.jsonl'), 'utf8')).records).toHaveLength(2);

    const bad = cli(['renew', 'гипотезы:H68', '--until', '2026-12-20']);
    expect(bad.code).not.toBe(0);
    expect(bad.out).toMatch(/раньше текущего/);

    const resolve = cli(['resolve', 'доска:k1']);
    expect(resolve.code).toBe(0);
    expect(parseWaivers(fs.readFileSync(path.join(dir, 'tasks', 'waivers.jsonl'), 'utf8')).records).toHaveLength(1);
  });
});

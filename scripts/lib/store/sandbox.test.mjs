// k4675: песочница программ агента - белый список db, лимиты и невозможность выйти наружу.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { DEFAULT_MAX_RESULT_BYTES, runProgram } from '../../../dsh-orchestrator/lib/store/sandbox.mjs';

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const run = (code, options = {}) => runProgram(code, { store, ...options });

describe('песочница: db', () => {
  it('программа читает карточки через db.cards.list() и возвращает сводку', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая' });
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'Вторая' });

    const result = run(`
      const cards = db.cards.list();
      return { total: cards.length, titles: cards.map((card) => card.title) };
    `);

    expect(result).toEqual({ ok: true, value: { total: 2, titles: ['Первая', 'Вторая'] }, logs: [], error: null });
  });

  it('запись через db видна store, а результат я проходит JSON-кругооборот', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });

    const result = run(`
      const card = db.cards.create({ id: 'k9', columnId: 'todo', title: 'Из песочницы' });
      return { card, count: db.cards.countByColumn('todo'), missing: db.cards.get('нет') };
    `);

    expect(result.ok).toBe(true);
    expect(result.value.card).toMatchObject({ id: 'k9', columnId: 'todo', title: 'Из песочницы', doneAt: null });
    expect(result.value.count).toBe(1);
    expect(result.value.missing).toBeNull();
    expect(store.cards.get('k9').title).toBe('Из песочницы');
  });

  it('ошибка store приходит в программу как обычная ошибка', () => {
    const result = run("db.cards.create({ id: 'k1', columnId: 'нет-такой', title: 'x' })");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/FOREIGN KEY/);
  });

  it('неизвестный метод db отклоняется', () => {
    const result = run('return db.cards.removeAll()');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/db.cards.removeAll is not a function/);
  });
});

describe('песочница: изоляция', () => {
  it('Node-глобали недоступны', () => {
    const result = run(`
      return ['require', 'process', 'fetch', 'setTimeout', 'setInterval', 'queueMicrotask', 'Buffer']
        .map((name) => name + ':' + typeof globalThis[name]);
    `);
    expect(result.ok).toBe(true);
    expect(result.value).toEqual([
      'require:undefined', 'process:undefined', 'fetch:undefined', 'setTimeout:undefined',
      'setInterval:undefined', 'queueMicrotask:undefined', 'Buffer:undefined',
    ]);
  });

  it("require('fs') не работает", () => {
    const result = run("require('fs')");
    expect(result.ok).toBe(false);
    expect(result.value).toBeNull();
    expect(result.error).toMatch(/require is not defined/);
  });

  it('process.exit не завершает хост', () => {
    const result = run('process.exit(1)');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/process is not defined/);
  });

  it('constructor host-функции db не выводит из песочницы', () => {
    const result = run("return db.cards.list.constructor('return typeof process')()");
    expect(result).toEqual({ ok: true, value: 'undefined', logs: [], error: null });
  });

  it('globalThis не отдаёт хост через constructor', () => {
    const result = run("return globalThis.constructor.constructor('return typeof process')()");
    expect(result).toEqual({ ok: true, value: 'undefined', logs: [], error: null });
  });

  it('prepareStackTrace не показывает host-функций', () => {
    const result = run(`
      Error.prepareStackTrace = (error, frames) => frames.map((frame) => {
        const fn = frame.getFunction();
        return fn ? fn.constructor('return typeof process')() : 'no-fn';
      });
      try { null.x; } catch (error) { return error.stack; }
    `);
    expect(result.ok).toBe(true);
    expect(result.value.every((entry) => entry === 'undefined' || entry === 'no-fn')).toBe(true);
  });

  it('геттер результата не получает host-функцию в caller', () => {
    const result = run(`
      return {
        get then() {
          try {
            const caller = arguments.callee.caller;
            return caller ? typeof caller.constructor('return process')() : 'no-caller';
          } catch {
            return 'blocked';
          }
        },
      };
    `);
    expect(result.ok).toBe(true);
    expect(['blocked', 'undefined', 'no-caller']).toContain(result.value.then);
  });

  it('необработанный reject из программы не роняет хост', () => {
    const result = run("Promise.reject(new Error('бум')); return 'ok'");
    expect(result).toEqual({ ok: true, value: 'ok', logs: [], error: null });
  });

  it('динамический import не подключает модули и не роняет хост', () => {
    const result = run(`
      import('node:fs').then(() => { throw new Error('fs доступен'); });
      return 'ok';
    `);
    expect(result).toEqual({ ok: true, value: 'ok', logs: [], error: null });
  });
});

describe('песочница: лимиты', () => {
  it('бесконечный цикл обрывается таймаутом', () => {
    const started = Date.now();
    const result = run('while (true) {}', { timeoutMs: 100 });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/TimeoutError/);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('таймаут ловит и бесконечную микрозадачу', () => {
    const result = run('Promise.resolve().then(() => { while (true) {} });', { timeoutMs: 100 });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/TimeoutError/);
  });

  it('огромный результат отклоняется по размеру', () => {
    const result = run("return { big: 'x'.repeat(" + (DEFAULT_MAX_RESULT_BYTES + 1) + ") }");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/RangeError: результат \d+ байт больше лимита/);
  });

  it('лимит памяти проверяется по факту', () => {
    const result = run(`
      const garbage = [];
      for (let i = 0; i < 200000; i += 1) garbage.push({ i });
      return garbage.length;
    `, { memoryMb: 0.001 });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/лимит памяти/);
  });

  it('promise и функция как результат отклоняются: только JSON', () => {
    expect(run('return Promise.resolve(1)').error).toMatch(/promise/);
    expect(run('return () => 1').error).toMatch(/не вернула JSON-значение/);
    expect(run('const x = 1;').error).toMatch(/не вернула JSON-значение/);
  });

  it('ошибка с падающими геттерами не срывает envelope', () => {
    const result = run(`
      throw {
        get name() { throw new Error('name'); },
        get message() { throw new Error('message'); },
      };
    `);
    expect(result.ok).toBe(false);
    expect(result.value).toBeNull();
    expect(typeof result.error).toBe('string');
  });

  it('значение результата - чистый JSON', () => {
    const result = run("return { when: new Date(0), map: new Map([['a', 1]]), list: [1, null, 'x'] }");
    expect(result.ok).toBe(true);
    expect(result.value).toEqual({ when: '1970-01-01T00:00:00.000Z', map: {}, list: [1, null, 'x'] });
  });
});

describe('песочница: логи', () => {
  it('console-вызовы попадают в logs, а не в stdout', () => {
    const result = run(`
      console.log('привет', { n: 1 });
      console.info('инфо');
      console.warn('осторожно');
      console.error('ошибка');
      return 42;
    `);
    expect(result).toEqual({
      ok: true,
      value: 42,
      logs: ['привет {"n":1}', 'инфо', 'осторожно', 'ошибка'],
      error: null,
    });
  });

  it('логи сохраняются и при обрыве по таймауту', () => {
    const result = run("console.log('до цикла'); while (true) {}", { timeoutMs: 100 });
    expect(result.ok).toBe(false);
    expect(result.logs).toEqual(['до цикла']);
  });

  it('болтливая программа не съедает память: потолок по числу строк', () => {
    const result = run('for (let i = 0; i < 1500; i += 1) console.log("строка " + i); return 1;');
    expect(result.ok).toBe(true);
    expect(result.logs).toHaveLength(1001);
    expect(result.logs[1000]).toBe('… логи обрезаны');
    expect(result.logs[0]).toBe('строка 0');
    expect(result.logs[999]).toBe('строка 999');
  });

  it('потолок логов по байтам: одна огромная строка тоже обрезается', () => {
    const result = run("console.log('x'.repeat(70000)); return 1;");
    expect(result.ok).toBe(true);
    expect(result.logs).toEqual(['… логи обрезаны']);
  });
});

describe('песочница: аргументы runProgram', () => {
  it('пустой код отклоняется', () => {
    expect(() => run('   ')).toThrow(/sandbox\.code/);
    expect(() => runProgram(42, { store })).toThrow(/sandbox\.code/);
  });

  it('без хранилища программа не запускается', () => {
    expect(() => runProgram('return 1')).toThrow(/sandbox\.store/);
  });

  it('лимиты обязаны быть положительными числами', () => {
    expect(() => run('return 1', { timeoutMs: 0 })).toThrow(/timeoutMs/);
    expect(() => run('return 1', { memoryMb: -1 })).toThrow(/memoryMb/);
    expect(() => run('return 1', { maxResultBytes: Number.NaN })).toThrow(/maxResultBytes/);
  });
});

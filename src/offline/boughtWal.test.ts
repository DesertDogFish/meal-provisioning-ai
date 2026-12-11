import { describe, it, expect, vi, afterEach } from 'vitest';

import { boughtWalKey, clearBoughtWal, readBoughtWal, writeBoughtWal } from './boughtWal';

/**
 * k1648: WAL последнего клика «куплено» — единственная синхронная durable-запись,
 * которая переживает убийство процесса до коммита Dexie.
 */
const TRIP = 't1';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('boughtWal', () => {
  it('пишет и читает последнюю операцию, дубли ключей убирает', () => {
    const written = writeBoughtWal(TRIP, ['1@100', '1@100', '2@200'], 42);

    expect(written).toEqual({ tripId: TRIP, keys: ['1@100', '2@200'], action: 'set', ts: 42 });
    expect(readBoughtWal(TRIP)).toEqual(written);
  });

  it('повторная запись заменяет, а не копит историю', () => {
    writeBoughtWal(TRIP, ['1@100'], 1);
    writeBoughtWal(TRIP, ['2@200'], 2);

    expect(readBoughtWal(TRIP)?.keys).toEqual(['2@200']);
    expect(readBoughtWal(TRIP)?.ts).toBe(2);
  });

  it('битый JSON и чужая запись читаются как отсутствие WAL', () => {
    localStorage.setItem(boughtWalKey(TRIP), '{не json');
    expect(readBoughtWal(TRIP)).toBeNull();

    localStorage.setItem(boughtWalKey(TRIP), JSON.stringify({ tripId: 'other', keys: [], action: 'set', ts: 1 }));
    expect(readBoughtWal(TRIP)).toBeNull();

    localStorage.setItem(boughtWalKey(TRIP), JSON.stringify({ tripId: TRIP, keys: [1], action: 'set', ts: 1 }));
    expect(readBoughtWal(TRIP)).toBeNull();
  });

  it('clear не удаляет более новый WAL, если отправка была старой', () => {
    writeBoughtWal(TRIP, ['1@100'], 10);

    clearBoughtWal(TRIP, 5);

    expect(readBoughtWal(TRIP)?.ts).toBe(10);

    clearBoughtWal(TRIP, 10);

    expect(readBoughtWal(TRIP)).toBeNull();
  });

  it('недоступный localStorage не роняет: запись null, чтение null, очистка молчит', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(writeBoughtWal(TRIP, ['1@100'])).toBeNull();

    vi.restoreAllMocks();
    writeBoughtWal(TRIP, ['1@100'], 1);
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('private'); });
    expect(readBoughtWal(TRIP)).toBeNull();

    vi.restoreAllMocks();
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => { throw new Error('private'); });
    expect(() => clearBoughtWal(TRIP)).not.toThrow();
  });
});

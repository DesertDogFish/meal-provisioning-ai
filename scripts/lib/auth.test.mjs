// k4928: token-авторизация data-интерфейса (§6.8) - loopback без токена, чужой адрес
// только с верным X-Orchestrator-Token, перевыпуск меняет хэш, токен не утекает в экспорт/логи.
// Каждый тест работает на временной БД; сеть не нужна.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DATA_AUTH_SETTING, DATA_TOKEN_HEADER, TOKEN_HASH_SETTING, checkRequest, createDataAuth,
  ensureToken, generateDataToken, reissueToken, tokenFromHeaders, tokenStatus, wrapDataRoute,
} from '../../dsh-orchestrator/lib/auth.mjs';
import { hashDataToken } from '../../dsh-orchestrator/lib/store/settings.mjs';
import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';
import { createSettingTools } from '../../dsh-orchestrator/lib/tools/settings.mjs';

const REMOTE = '10.0.0.5';
const withToken = (token) => ({ [DATA_TOKEN_HEADER]: token });

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('токен data-интерфейса: генерация и хранение', () => {
  it('generateDataToken: 32 байта base64url, каждый раз новый', () => {
    const first = generateDataToken();
    const second = generateDataToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(first, 'base64url')).toHaveLength(32);
    expect(first).not.toBe(second);
  });

  it('ensureToken: токен отдаётся один раз, в settings остаётся только sha256', () => {
    const token = ensureToken(store);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(store.settings.get(TOKEN_HASH_SETTING)).toBe(hashDataToken(token));
    expect(JSON.stringify(store.settings.all())).not.toContain(token);
    expect(ensureToken(store)).toBeNull();
  });

  it('ensureToken не перевыпускает уже заданный токен', () => {
    const known = hashDataToken('known');
    store.settings.set(TOKEN_HASH_SETTING, known);
    expect(ensureToken(store)).toBeNull();
    expect(store.settings.get(TOKEN_HASH_SETTING)).toBe(known);
  });

  it('tokenStatus: только флаг заданности, без значения', () => {
    const token = ensureToken(store);
    expect(tokenStatus(store)).toEqual({ set: true });
    expect(JSON.stringify(tokenStatus(store))).not.toContain(token);
    store.settings.set(TOKEN_HASH_SETTING, '');
    expect(tokenStatus(store)).toEqual({ set: false });
  });

  it('без store - TypeError, а не тихий отказ', () => {
    expect(() => ensureToken()).toThrow(/store/);
    expect(() => checkRequest({ remoteAddress: '127.0.0.1' })).toThrow(/store/);
  });
});

describe('tokenFromHeaders', () => {
  it('точное имя, любой регистр, массив значений Node', () => {
    expect(tokenFromHeaders(withToken('abc'))).toBe('abc');
    expect(tokenFromHeaders({ 'x-orchestrator-token': 'abc' })).toBe('abc');
    expect(tokenFromHeaders({ 'X-ORCHESTRATOR-TOKEN': ['abc', 'other'] })).toBe('abc');
    expect(tokenFromHeaders({ 'x-orchestrator-token': ['abc'] })).toBe('abc');
  });

  it('Headers fetch/MCP читается через get', () => {
    expect(tokenFromHeaders(new Headers({ [DATA_TOKEN_HEADER]: 'abc' }))).toBe('abc');
  });

  it('нет заголовка или значение не строка - пусто', () => {
    expect(tokenFromHeaders({})).toBe('');
    expect(tokenFromHeaders()).toBe('');
    expect(tokenFromHeaders({ 'x-orchestrator-token': 42 })).toBe('');
    expect(tokenFromHeaders({ 'other-header': 'abc' })).toBe('');
  });
});

describe('checkRequest: loopback без токена, чужой адрес только с токеном', () => {
  it('loopback (127.0.0.1, ::1) разрешён без токена', () => {
    ensureToken(store);
    expect(checkRequest({ remoteAddress: '127.0.0.1', store })).toEqual({ ok: true, reason: 'loopback' });
    expect(checkRequest({ remoteAddress: '::1', store })).toEqual({ ok: true, reason: 'loopback' });
    expect(checkRequest({ remoteAddress: '::ffff:127.0.0.1', store }).ok).toBe(true);
  });

  it('чужой адрес без токена - отказ с причиной 401', () => {
    ensureToken(store);
    const verdict = checkRequest({ remoteAddress: REMOTE, store });
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain(DATA_TOKEN_HEADER);
  });

  it('чужой адрес с верным токеном - ok, с неверным - отказ', () => {
    const token = ensureToken(store);
    expect(checkRequest({ headers: withToken(token), remoteAddress: REMOTE, store }))
      .toEqual({ ok: true, reason: 'token' });
    expect(checkRequest({ headers: withToken(token + 'x'), remoteAddress: REMOTE, store }))
      .toEqual({ ok: false, reason: 'неверный токен' });
  });

  it('хэш не работает как токен', () => {
    const token = ensureToken(store);
    expect(checkRequest({ headers: withToken(hashDataToken(token)), remoteAddress: REMOTE, store }).ok).toBe(false);
  });

  it('хэш не настроен - чужой адрес отклоняется даже с любым токеном', () => {
    expect(checkRequest({ remoteAddress: REMOTE, store }))
      .toEqual({ ok: false, reason: 'access.tokenHash не настроен' });
    expect(checkRequest({ headers: withToken('any'), remoteAddress: REMOTE, store }).ok).toBe(false);
  });

  it('access.dataAuth=true требует токен и с loopback', () => {
    const token = ensureToken(store);
    store.settings.set(DATA_AUTH_SETTING, true);
    expect(checkRequest({ remoteAddress: '127.0.0.1', store }).ok).toBe(false);
    expect(checkRequest({ headers: withToken(token), remoteAddress: '127.0.0.1', store }).ok).toBe(true);
  });

  it('IPv6-mapped внешний адрес не считается loopback', () => {
    ensureToken(store);
    expect(checkRequest({ remoteAddress: '::ffff:10.0.0.5', store }).ok).toBe(false);
  });
});

describe('границы токена: форма и длина не влияют на сравнение', () => {
  it('токен длиной не кратной 4 (без паддинга base64url) принимается по хэшу', () => {
    store.settings.set(TOKEN_HASH_SETTING, hashDataToken('abc'));
    expect(checkRequest({ headers: withToken('abc'), remoteAddress: REMOTE, store }))
      .toEqual({ ok: true, reason: 'token' });
    expect(checkRequest({ headers: withToken('ab'), remoteAddress: REMOTE, store }))
      .toEqual({ ok: false, reason: 'неверный токен' });
  });

  it('заголовок с лишними пробелами: trim до хэширования', () => {
    const token = ensureToken(store);
    expect(tokenFromHeaders({ [DATA_TOKEN_HEADER]: '  ' + token + '\t ' })).toBe(token);
    expect(checkRequest({ headers: withToken('  ' + token + '  '), remoteAddress: REMOTE, store }))
      .toEqual({ ok: true, reason: 'token' });
  });

  it('сравнение по sha256 постоянной длины: токены 1 и 100000 символов не ломают проверку', () => {
    const token = ensureToken(store);
    const lengths = [1, 3, 43, 1000, 100000].map((n) => hashDataToken('x'.repeat(n)).length);
    expect(new Set(lengths)).toEqual(new Set([64]));
    expect(checkRequest({ headers: withToken('x'.repeat(100000)), remoteAddress: REMOTE, store }).ok).toBe(false);
    expect(checkRequest({ headers: withToken(token.slice(0, 1)), remoteAddress: REMOTE, store }).ok).toBe(false);
  });
});

describe('перевыпуск токена', () => {
  it('reissueToken меняет хэш: старый токен отклоняется, новый работает', () => {
    const first = ensureToken(store);
    const second = reissueToken(store);
    expect(second).not.toBe(first);
    expect(store.settings.get(TOKEN_HASH_SETTING)).toBe(hashDataToken(second));
    expect(checkRequest({ headers: withToken(first), remoteAddress: REMOTE, store }).ok).toBe(false);
    expect(checkRequest({ headers: withToken(second), remoteAddress: REMOTE, store }).ok).toBe(true);
  });

  it('перевыпуск работает и когда токена ещё не было', () => {
    const token = reissueToken(store);
    expect(store.settings.get(TOKEN_HASH_SETTING)).toBe(hashDataToken(token));
    expect(checkRequest({ headers: withToken(token), remoteAddress: REMOTE, store }).ok).toBe(true);
  });
});

describe('обёртка data-роутов', () => {
  it('без допуска обработчик не вызывается: отказ 401 с причиной', () => {
    ensureToken(store);
    let calls = 0;
    const route = wrapDataRoute(() => { calls += 1; return { ok: true }; }, { store });
    const noHeader = route({ remoteAddress: REMOTE });
    expect(noHeader).toMatchObject({ ok: false, status: 401 });
    expect(noHeader.error).toContain(DATA_TOKEN_HEADER);
    const wrong = route({ headers: withToken('wrong-secret'), remoteAddress: REMOTE });
    expect(wrong).toMatchObject({ ok: false, status: 401, error: 'неверный токен' });
    expect(JSON.stringify(wrong)).not.toContain('wrong-secret');
    expect(calls).toBe(0);
  });

  it('допущенный запрос доходит до обработчика с тем же запросом', () => {
    const token = ensureToken(store);
    const route = wrapDataRoute((request) => ({ ok: true, method: request.method }), { store });
    expect(route({ headers: withToken(token), remoteAddress: REMOTE, method: 'cards.list' }))
      .toEqual({ ok: true, method: 'cards.list' });
    expect(route({ remoteAddress: '127.0.0.1', method: 'cards.get' })).toEqual({ ok: true, method: 'cards.get' });
  });

  it('createDataAuth собирает токен, статус, проверку и обёртку над одним store', () => {
    const auth = createDataAuth({ store });
    const token = auth.ensureToken();
    expect(auth.ensureToken()).toBeNull();
    expect(auth.tokenStatus()).toEqual({ set: true });
    expect(auth.checkRequest({ headers: withToken(token), remoteAddress: REMOTE }).ok).toBe(true);
    expect(auth.wrapRoute(() => 'reached')({ headers: withToken(token), remoteAddress: REMOTE })).toBe('reached');
    expect(auth.wrapRoute(() => 'reached')({ remoteAddress: REMOTE })).toMatchObject({ ok: false, status: 401 });
  });
});

describe('токен не попадает в экспорт и логи', () => {
  it('setting_show отдаёт только флаг, значение и хэш - нет', () => {
    ensureToken(store);
    const settings = createSettingTools({ store, actor: 'user' });
    expect(settings.settingShow({ key: TOKEN_HASH_SETTING }))
      .toEqual({ key: TOKEN_HASH_SETTING, secret: true, set: true });
  });

  it('журнал событий не содержит ни токена, ни хэша', () => {
    const token = ensureToken(store);
    reissueToken(store);
    const journal = JSON.stringify(store.events.list({ limit: 100 }));
    expect(journal).not.toContain(token);
    expect(journal).not.toContain(hashDataToken(token));
  });
});

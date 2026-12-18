// k4928: token-авторизация data-интерфейса (§6.8) - loopback без токена, чужой адрес
// только с верным X-Orchestrator-Token, перевыпуск меняет хэш, токен не утекает в экспорт/логи.
// Каждый тест работает на временной БД; сеть не нужна.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  DATA_AUTH_SETTING, DATA_TOKEN_HEADER, TOKEN_HASH_SETTING, checkRequest, createDataAuth,
  ensureToken, generateDataToken, reissueToken, tokenFromHeaders, tokenStatus, wrapDataRoute,
} from './auth.mjs';
import { hashDataToken } from './store/settings.mjs';
import { openStore } from './store/index.mjs';
import { createSettingTools } from './tools/settings.mjs';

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
    assert.match(first, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(Buffer.from(first, 'base64url').length, 32);
    assert.notEqual(first, second);
  });

  it('ensureToken: токен отдаётся один раз, в settings остаётся только sha256', () => {
    const token = ensureToken(store);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(store.settings.get(TOKEN_HASH_SETTING), hashDataToken(token));
    assert.ok(!JSON.stringify(store.settings.all()).includes(token));
    assert.equal(ensureToken(store), null);
  });

  it('ensureToken не перевыпускает уже заданный токен', () => {
    const known = hashDataToken('known');
    store.settings.set(TOKEN_HASH_SETTING, known);
    assert.equal(ensureToken(store), null);
    assert.equal(store.settings.get(TOKEN_HASH_SETTING), known);
  });

  it('tokenStatus: только флаг заданности, без значения', () => {
    const token = ensureToken(store);
    assert.deepEqual(tokenStatus(store), { set: true });
    assert.ok(!JSON.stringify(tokenStatus(store)).includes(token));
    store.settings.set(TOKEN_HASH_SETTING, '');
    assert.deepEqual(tokenStatus(store), { set: false });
  });

  it('без store - TypeError, а не тихий отказ', () => {
    assert.throws(() => ensureToken(), /store/);
    assert.throws(() => checkRequest({ remoteAddress: '127.0.0.1' }), /store/);
  });
});

describe('tokenFromHeaders', () => {
  it('точное имя, любой регистр, массив значений Node', () => {
    assert.equal(tokenFromHeaders(withToken('abc')), 'abc');
    assert.equal(tokenFromHeaders({ 'x-orchestrator-token': 'abc' }), 'abc');
    assert.equal(tokenFromHeaders({ 'X-ORCHESTRATOR-TOKEN': ['abc', 'other'] }), 'abc');
    assert.equal(tokenFromHeaders({ 'x-orchestrator-token': ['abc'] }), 'abc');
  });

  it('Headers fetch/MCP читается через get', () => {
    assert.equal(tokenFromHeaders(new Headers({ [DATA_TOKEN_HEADER]: 'abc' })), 'abc');
  });

  it('нет заголовка или значение не строка - пусто', () => {
    assert.equal(tokenFromHeaders({}), '');
    assert.equal(tokenFromHeaders(), '');
    assert.equal(tokenFromHeaders({ 'x-orchestrator-token': 42 }), '');
    assert.equal(tokenFromHeaders({ 'other-header': 'abc' }), '');
  });
});

describe('checkRequest: loopback без токена, чужой адрес только с токеном', () => {
  it('loopback (127.0.0.1, ::1) разрешён без токена', () => {
    ensureToken(store);
    assert.deepEqual(checkRequest({ remoteAddress: '127.0.0.1', store }), { ok: true, reason: 'loopback' });
    assert.deepEqual(checkRequest({ remoteAddress: '::1', store }), { ok: true, reason: 'loopback' });
    assert.equal(checkRequest({ remoteAddress: '::ffff:127.0.0.1', store }).ok, true);
  });

  it('чужой адрес без токена - отказ с причиной 401', () => {
    ensureToken(store);
    const verdict = checkRequest({ remoteAddress: REMOTE, store });
    assert.equal(verdict.ok, false);
    assert.ok(verdict.reason.includes(DATA_TOKEN_HEADER));
  });

  it('чужой адрес с верным токеном - ok, с неверным - отказ', () => {
    const token = ensureToken(store);
    assert.deepEqual(checkRequest({ headers: withToken(token), remoteAddress: REMOTE, store }), { ok: true, reason: 'token' });
    assert.deepEqual(checkRequest({ headers: withToken(token + 'x'), remoteAddress: REMOTE, store }), { ok: false, reason: 'неверный токен' });
  });

  it('хэш не работает как токен', () => {
    const token = ensureToken(store);
    assert.equal(checkRequest({ headers: withToken(hashDataToken(token)), remoteAddress: REMOTE, store }).ok, false);
  });

  it('хэш не настроен - чужой адрес отклоняется даже с любым токеном', () => {
    assert.deepEqual(checkRequest({ remoteAddress: REMOTE, store }), { ok: false, reason: 'access.tokenHash не настроен' });
    assert.equal(checkRequest({ headers: withToken('any'), remoteAddress: REMOTE, store }).ok, false);
  });

  it('access.dataAuth=true требует токен и с loopback', () => {
    const token = ensureToken(store);
    store.settings.set(DATA_AUTH_SETTING, true);
    assert.equal(checkRequest({ remoteAddress: '127.0.0.1', store }).ok, false);
    assert.equal(checkRequest({ headers: withToken(token), remoteAddress: '127.0.0.1', store }).ok, true);
  });

  it('IPv6-mapped внешний адрес не считается loopback', () => {
    ensureToken(store);
    assert.equal(checkRequest({ remoteAddress: '::ffff:10.0.0.5', store }).ok, false);
  });
});

describe('границы токена: форма и длина не влияют на сравнение', () => {
  it('токен длиной не кратной 4 (без паддинга base64url) принимается по хэшу', () => {
    store.settings.set(TOKEN_HASH_SETTING, hashDataToken('abc'));
    assert.deepEqual(checkRequest({ headers: withToken('abc'), remoteAddress: REMOTE, store }), { ok: true, reason: 'token' });
    assert.deepEqual(checkRequest({ headers: withToken('ab'), remoteAddress: REMOTE, store }), { ok: false, reason: 'неверный токен' });
  });

  it('заголовок с лишними пробелами: trim до хэширования', () => {
    const token = ensureToken(store);
    assert.equal(tokenFromHeaders({ [DATA_TOKEN_HEADER]: '  ' + token + '\t ' }), token);
    assert.deepEqual(checkRequest({ headers: withToken('  ' + token + '  '), remoteAddress: REMOTE, store }), { ok: true, reason: 'token' });
  });

  it('сравнение по sha256 постоянной длины: токены 1 и 100000 символов не ломают проверку', () => {
    const token = ensureToken(store);
    const lengths = [1, 3, 43, 1000, 100000].map((n) => hashDataToken('x'.repeat(n)).length);
    assert.deepEqual(new Set(lengths), new Set([64]));
    assert.equal(checkRequest({ headers: withToken('x'.repeat(100000)), remoteAddress: REMOTE, store }).ok, false);
    assert.equal(checkRequest({ headers: withToken(token.slice(0, 1)), remoteAddress: REMOTE, store }).ok, false);
  });
});

describe('перевыпуск токена', () => {
  it('reissueToken меняет хэш: старый токен отклоняется, новый работает', () => {
    const first = ensureToken(store);
    const second = reissueToken(store);
    assert.notEqual(second, first);
    assert.equal(store.settings.get(TOKEN_HASH_SETTING), hashDataToken(second));
    assert.equal(checkRequest({ headers: withToken(first), remoteAddress: REMOTE, store }).ok, false);
    assert.equal(checkRequest({ headers: withToken(second), remoteAddress: REMOTE, store }).ok, true);
  });

  it('перевыпуск работает и когда токена ещё не было', () => {
    const token = reissueToken(store);
    assert.equal(store.settings.get(TOKEN_HASH_SETTING), hashDataToken(token));
    assert.equal(checkRequest({ headers: withToken(token), remoteAddress: REMOTE, store }).ok, true);
  });
});

describe('обёртка data-роутов', () => {
  it('без допуска обработчик не вызывается: отказ 401 с причиной', () => {
    ensureToken(store);
    let calls = 0;
    const route = wrapDataRoute(() => { calls += 1; return { ok: true }; }, { store });
    const noHeader = route({ remoteAddress: REMOTE });
    assert.partialDeepStrictEqual(noHeader, { ok: false, status: 401 });
    assert.ok(noHeader.error.includes(DATA_TOKEN_HEADER));
    const wrong = route({ headers: withToken('wrong-secret'), remoteAddress: REMOTE });
    assert.partialDeepStrictEqual(wrong, { ok: false, status: 401, error: 'неверный токен' });
    assert.ok(!JSON.stringify(wrong).includes('wrong-secret'));
    assert.equal(calls, 0);
  });

  it('допущенный запрос доходит до обработчика с тем же запросом', () => {
    const token = ensureToken(store);
    const route = wrapDataRoute((request) => ({ ok: true, method: request.method }), { store });
    assert.deepEqual(route({ headers: withToken(token), remoteAddress: REMOTE, method: 'cards.list' }), { ok: true, method: 'cards.list' });
    assert.deepEqual(route({ remoteAddress: '127.0.0.1', method: 'cards.get' }), { ok: true, method: 'cards.get' });
  });

  it('createDataAuth собирает токен, статус, проверку и обёртку над одним store', () => {
    const auth = createDataAuth({ store });
    const token = auth.ensureToken();
    assert.equal(auth.ensureToken(), null);
    assert.deepEqual(auth.tokenStatus(), { set: true });
    assert.equal(auth.checkRequest({ headers: withToken(token), remoteAddress: REMOTE }).ok, true);
    assert.equal(auth.wrapRoute(() => 'reached')({ headers: withToken(token), remoteAddress: REMOTE }), 'reached');
    assert.partialDeepStrictEqual(auth.wrapRoute(() => 'reached')({ remoteAddress: REMOTE }), { ok: false, status: 401 });
  });
});

describe('токен не попадает в экспорт и логи', () => {
  it('setting_show отдаёт только флаг, значение и хэш - нет', () => {
    ensureToken(store);
    const settings = createSettingTools({ store, actor: 'user' });
    assert.deepEqual(settings.settingShow({ key: TOKEN_HASH_SETTING }), { key: TOKEN_HASH_SETTING, secret: true, set: true });
  });

  it('журнал событий не содержит ни токена, ни хэша', () => {
    const token = ensureToken(store);
    reissueToken(store);
    const journal = JSON.stringify(store.events.list({ limit: 100 }));
    assert.ok(!journal.includes(token));
    assert.ok(!journal.includes(hashDataToken(token)));
  });
});

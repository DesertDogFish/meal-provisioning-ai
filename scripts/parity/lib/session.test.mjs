/**
 * k1569: самотесты чистой функции `tripIdFrom` (разбор id похода из href,
 * `data-testid` карточки, `data-trip-id` и `location.pathname`).
 *
 * Функция появилась потому, что гейт паритета терял id похода: после правок
 * сайдбара/списка карточки похода стали `article.trip-card` с onClick, а не
 * ссылками `a[href*="/trips/"]`. Прогон: `node --test scripts/parity/lib/*.test.mjs`.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { storageStateOf, tripIdFrom } from './session.mjs';

describe('storageStateOf — анонимный профиль экранов входа (k1987)', () => {
  it('anonymous: true не берёт кэш авторизации', () => {
    assert.equal(storageStateOf(true, '/tmp/auth.json'), undefined);
  });

  it('обычный экран берёт кэш, если он есть', () => {
    assert.equal(storageStateOf(false, '/tmp/auth.json'), '/tmp/auth.json');
  });

  it('без кэша — undefined', () => {
    assert.equal(storageStateOf(false, null), undefined);
  });
});

describe('tripIdFrom — ссылки и пути', () => {
  it('относительный href карточки-ссылки', () => {
    assert.equal(tripIdFrom('/trips/12'), '12');
  });

  it('href со стадией и query', () => {
    assert.equal(tripIdFrom('/trips/12?stage=menu'), '12');
    assert.equal(tripIdFrom('/trips/32?stage=checks&v=1'), '32');
  });

  it('абсолютный URL (link.href)', () => {
    assert.equal(tripIdFrom('http://localhost:5173/trips/7'), '7');
    assert.equal(tripIdFrom('https://provision.app/trips/7?stage=menu'), '7');
  });

  it('pathname после клика по карточке', () => {
    assert.equal(tripIdFrom('/trips/32'), '32');
  });

  it('вложенный путь (печать похода) даёт тот же id', () => {
    assert.equal(tripIdFrom('/trips/5/print'), '5');
  });

  it('строковый нечисловой id (uuid-подобный) сохраняется целиком', () => {
    assert.equal(tripIdFrom('/trips/9f8e7d6c-1a2b'), '9f8e7d6c-1a2b');
  });

  it('urlencoded id раскодируется; пробел в id — не id', () => {
    assert.equal(tripIdFrom('/trips/a%2Db'), 'a-b');
    assert.equal(tripIdFrom('/trips/a%20b'), null);
  });
});

describe('tripIdFrom — data-атрибуты карточки', () => {
  it('data-testid="trip-card-<id>"', () => {
    assert.equal(tripIdFrom('trip-card-12'), '12');
    assert.equal(tripIdFrom('trip-card-32'), '32');
  });

  it('data-testid карточки с нечисловым id', () => {
    assert.equal(tripIdFrom('trip-card-abc-1'), 'abc-1');
  });

  it('data-trip-id — голый id', () => {
    assert.equal(tripIdFrom('7'), '7');
    assert.equal(tripIdFrom(' 42 '), '42');
  });
});

describe('tripIdFrom — отрицательные случаи', () => {
  it('пустые значения', () => {
    for (const v of [null, undefined, '', '   ']) assert.equal(tripIdFrom(v), null);
  });

  it('сам список походов id не даёт', () => {
    assert.equal(tripIdFrom('/trips'), null);
    assert.equal(tripIdFrom('/trips/'), null);
    assert.equal(tripIdFrom('http://localhost:5173/trips'), null);
  });

  it('служебные и чужие маршруты', () => {
    assert.equal(tripIdFrom('/login'), null);
    assert.equal(tripIdFrom('/products'), null);
    assert.equal(tripIdFrom('/trips/new'), null);
    assert.equal(tripIdFrom('trip-card-'), null);
    assert.equal(tripIdFrom('trip-card-new'), null);
  });

  it('мусор вместо id', () => {
    assert.equal(tripIdFrom('?stage=menu'), null);
    assert.equal(tripIdFrom('/trips/'), null);
  });
});

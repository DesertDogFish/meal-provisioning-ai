/// <reference types="vitest/globals" />
/**
 * k1697: локальная БД решений по разбору (IndexedDB) + обмен с сервером.
 *
 * Держим правила, из-за которых решение иначе потерялось бы: запись всегда
 * локальная, недосланное не перетирается сервером, удаление офлайн живёт
 * томбстоуном до успешного DELETE.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from './indexedDb';
import type { ResolutionDecisionRow } from './schema';
import {
  dropDecisionRow,
  markDecisionSynced,
  mergeServerDecisions,
  migrateLegacyDecisionKeys,
  pendingDecisionCount,
  pendingDecisions,
  purgeLegacyTasteDecisions,
  readLocalDecisions,
  saveLocalDecision,
  tombstoneLocalDecision,
} from './resolutionDecisions';

beforeEach(async () => {
  await db.resolutionDecisions.clear();
  localStorage.clear();
});

describe('resolutionDecisions — локальная БД', () => {
  it('решение пишется локально и сразу видно в наборах', async () => {
    await saveLocalDecision('соль', 'Соль', 'DEFERRED');
    const sets = await readLocalDecisions();
    expect(sets.DEFERRED.has('соль')).toBe(true);
    expect(sets.REJECTED.size).toBe(0);
    expect(await pendingDecisionCount()).toBe(1);
  });

  it('одно название держит несколько решений (ключ nameNorm+decision)', async () => {
    await saveLocalDecision('соль', 'Соль', 'DEFERRED');
    await saveLocalDecision('соль', 'Соль', 'REJECTED');
    // повтор того же решения не плодит строку
    await saveLocalDecision('соль', 'Соль', 'REJECTED');
    expect(await db.resolutionDecisions.count()).toBe(2);
    const sets = await readLocalDecisions();
    expect(sets.DEFERRED.has('соль')).toBe(true);
    expect(sets.REJECTED.has('соль')).toBe(true);
    // отдельного набора TASTE больше нет: «по вкусу» = 0
    expect(Object.keys(sets).sort()).toEqual(['DEFERRED', 'REJECTED']);
  });

  it('старое решение TASTE читается как 0: не попадает в наборы и вычищается', async () => {
    await db.resolutionDecisions.put({
      nameNorm: 'соль',
      externalName: 'Соль',
      decision: 'TASTE' as never,
      updatedAt: Date.now(),
      syncStatus: 'synced',
    } as ResolutionDecisionRow);
    const sets = await readLocalDecisions();
    expect(Object.keys(sets).sort()).toEqual(['DEFERRED', 'REJECTED']);
    expect(await purgeLegacyTasteDecisions()).toBe(1);
    expect(await db.resolutionDecisions.count()).toBe(0);
  });

  it('удаление офлайн: томбстоун скрывает решение, но остаётся в ожидании', async () => {
    await saveLocalDecision('соль', 'Соль', 'REJECTED');
    await markDecisionSynced('соль', 'REJECTED');
    expect(await pendingDecisionCount()).toBe(0);

    await tombstoneLocalDecision('соль', 'REJECTED');
    expect((await readLocalDecisions()).REJECTED.has('соль')).toBe(false);
    expect(await pendingDecisionCount()).toBe(1);
    expect((await pendingDecisions())[0].syncStatus).toBe('deleted');

    await dropDecisionRow('соль', 'REJECTED');
    expect(await db.resolutionDecisions.count()).toBe(0);
  });

  it('слияние с сервером не перетирает недосланное и убирает исчезнувшее', async () => {
    await saveLocalDecision('a', 'А', 'REJECTED', 'pending');
    await saveLocalDecision('c', 'В', 'DEFERRED', 'synced');
    const iso = new Date().toISOString();

    await mergeServerDecisions([
      { nameNorm: 'a', externalName: 'Чужое имя', decision: 'REJECTED', updatedAt: iso },
      { nameNorm: 'b', externalName: 'Б', decision: 'DEFERRED', updatedAt: iso },
      // старое серверное решение TASTE клиенту больше не нужно: читается как 0
      { nameNorm: 'legacy', externalName: 'Старое', decision: 'TASTE' as never, updatedAt: iso },
    ]);

    const rows = await db.resolutionDecisions.toArray();
    const a = rows.find((r) => r.nameNorm === 'a');
    expect(a?.externalName).toBe('А');
    expect(a?.syncStatus).toBe('pending');
    expect(rows.find((r) => r.nameNorm === 'b')?.syncStatus).toBe('synced');
    expect(rows.find((r) => r.nameNorm === 'c')).toBeUndefined();
    expect(rows.find((r) => r.nameNorm === 'legacy')).toBeUndefined();
  });

  it('старые localStorage-ключи переносятся один раз; ключ «по вкусу» просто удаляется', async () => {
    localStorage.setItem('pv-resolution-taste', JSON.stringify(['соль', 'перец']));
    localStorage.setItem('pv-resolution-deferred', JSON.stringify(['лук']));
    const moved = await migrateLegacyDecisionKeys(['pv-resolution-taste', 'pv-resolution-deferred']);
    // «по вкусу» больше нет состояния: переносить нечего, ключ только чистится
    expect(moved).toBe(1);
    expect(localStorage.getItem('pv-resolution-taste')).toBeNull();
    expect(localStorage.getItem('pv-resolution-deferred')).toBeNull();
    const sets = await readLocalDecisions();
    expect([...sets.DEFERRED]).toEqual(['лук']);
    expect(Object.keys(sets).sort()).toEqual(['DEFERRED', 'REJECTED']);
    // повтор безопасен: ключей уже нет
    expect(await migrateLegacyDecisionKeys(['pv-resolution-taste', 'pv-resolution-deferred'])).toBe(0);
  });
});

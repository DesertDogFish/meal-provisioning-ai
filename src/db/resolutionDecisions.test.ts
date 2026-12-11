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
import {
  dropDecisionRow,
  markDecisionSynced,
  mergeServerDecisions,
  migrateLegacyDecisionKeys,
  pendingDecisionCount,
  pendingDecisions,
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
    await saveLocalDecision('соль', 'Соль', 'TASTE');
    // повтор того же решения не плодит строку
    await saveLocalDecision('соль', 'Соль', 'TASTE');
    expect(await db.resolutionDecisions.count()).toBe(2);
    const sets = await readLocalDecisions();
    expect(sets.DEFERRED.has('соль')).toBe(true);
    expect(sets.TASTE.has('соль')).toBe(true);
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
    await saveLocalDecision('c', 'В', 'TASTE', 'synced');
    const iso = new Date().toISOString();

    await mergeServerDecisions([
      { nameNorm: 'a', externalName: 'Чужое имя', decision: 'REJECTED', updatedAt: iso },
      { nameNorm: 'b', externalName: 'Б', decision: 'DEFERRED', updatedAt: iso },
    ]);

    const rows = await db.resolutionDecisions.toArray();
    const a = rows.find((r) => r.nameNorm === 'a');
    expect(a?.externalName).toBe('А');
    expect(a?.syncStatus).toBe('pending');
    expect(rows.find((r) => r.nameNorm === 'b')?.syncStatus).toBe('synced');
    expect(rows.find((r) => r.nameNorm === 'c')).toBeUndefined();
  });

  it('старые localStorage-ключи переносятся один раз и удаляются', async () => {
    localStorage.setItem('pv-resolution-taste', JSON.stringify(['соль', 'перец']));
    const moved = await migrateLegacyDecisionKeys(['pv-resolution-taste']);
    expect(moved).toBe(2);
    expect(localStorage.getItem('pv-resolution-taste')).toBeNull();
    const sets = await readLocalDecisions();
    expect([...sets.TASTE].sort()).toEqual(['перец', 'соль']);
    // повтор безопасен: ключа уже нет
    expect(await migrateLegacyDecisionKeys(['pv-resolution-taste'])).toBe(0);
  });
});

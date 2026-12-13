import type { ResolutionDecisionDto, ResolutionDecisionKind } from '../types/resolution';

import { db } from './indexedDb';
import type { ResolutionDecisionRow } from './schema';

/**
 * k1697: локальное хранилище решений по разбору названий + обмен с сервером.
 *
 * Контракт (решение владельца): данные разбора лежат в локальной БД приложения и
 * синкаются на сервер. Поэтому запись ВСЕГДА сначала локальная (офлайн не теряет
 * нажатие), а отправка на сервер догоняет: успех помечает строку synced, неудача
 * оставляет pending/deleted до следующего открытия экрана.
 *
 * Ключ [nameNorm+decision]: у одного названия могут быть и «отложено», и
 * отклонение одновременно.
 *
 * k2484: решения TASTE больше нет. Старые строки «по вкусу» читаются как 0
 * (никакого состояния) и вычищаются при загрузке.
 */

export interface LocalDecisionSets {
  REJECTED: Set<string>;
  DEFERRED: Set<string>;
}

/** Устаревшее решение «по вкусу»: в БД могло остаться со старых версий. */
const LEGACY_TASTE = 'TASTE';

/** Сколько строк разбора максимум читаем (защита от распухшей базы). */
const MAX_ROWS = 5000;

const emptySets = (): LocalDecisionSets => ({
  REJECTED: new Set(),
  DEFERRED: new Set(),
});

/**
 * Решения из локальной БД; томбстоуны (ещё не удалённые на сервере) не показываем.
 * Старое TASTE пропускаем: «по вкусу» = 0, отдельного состояния нет.
 */
export async function readLocalDecisions(): Promise<LocalDecisionSets> {
  const out = emptySets();
  const rows = await db.resolutionDecisions.limit(MAX_ROWS).toArray();
  for (const row of rows) {
    if (row.syncStatus === 'deleted') continue;
    if ((row.decision as string) === LEGACY_TASTE) continue;
    out[row.decision].add(row.nameNorm);
  }
  return out;
}

/**
 * Удалить устаревшие строки TASTE из локальной БД.
 *
 * Это не данные владельца, а старый флаг экрана: «по вкусу» больше не состояние,
 * поэтому строка читается как 0 и хранить её незачем. Локальная БД восстановима
 * с сервера, серверные строки не трогаем.
 */
export async function purgeLegacyTasteDecisions(): Promise<number> {
  const rows = await db.resolutionDecisions.toArray();
  const legacy = rows.filter((row) => (row.decision as string) === LEGACY_TASTE);
  for (const row of legacy) {
    await db.resolutionDecisions.delete([row.nameNorm, row.decision]);
  }
  return legacy.length;
}

/** Сколько решений ждёт отправки (pending + deleted), без устаревшего TASTE. */
export async function pendingDecisionCount(): Promise<number> {
  const rows = await db.resolutionDecisions.where('syncStatus').anyOf('pending', 'deleted').toArray();
  return rows.filter((row) => (row.decision as string) !== LEGACY_TASTE).length;
}

/** Записать решение локально (по умолчанию «ждёт отправки»). */
export async function saveLocalDecision(
  nameNorm: string,
  externalName: string,
  decision: ResolutionDecisionKind,
  syncStatus: 'pending' | 'synced' = 'pending',
): Promise<void> {
  await db.resolutionDecisions.put({
    nameNorm,
    decision,
    externalName,
    updatedAt: Date.now(),
    syncStatus,
  });
}

/**
 * Пометить решение удалённым, но не удалять строку: если DELETE не уйдёт
 * (офлайн), томбстоун отправится при следующей загрузке.
 */
export async function tombstoneLocalDecision(
  nameNorm: string,
  decision: ResolutionDecisionKind,
): Promise<void> {
  const existing = await db.resolutionDecisions.get([nameNorm, decision]);
  if (!existing) return;
  await db.resolutionDecisions.put({ ...existing, updatedAt: Date.now(), syncStatus: 'deleted' });
}

/** Сервер принял PUT решения. */
export async function markDecisionSynced(
  nameNorm: string,
  decision: ResolutionDecisionKind,
): Promise<void> {
  await db.resolutionDecisions.update([nameNorm, decision], { syncStatus: 'synced' });
}

/** Сервер принял DELETE — строку можно убрать совсем. */
export async function dropDecisionRow(
  nameNorm: string,
  decision: ResolutionDecisionKind,
): Promise<void> {
  await db.resolutionDecisions.delete([nameNorm, decision]);
}

/** Недосланные решения для повтора (порядок по времени правки), без устаревшего TASTE. */
export async function pendingDecisions(): Promise<ResolutionDecisionRow[]> {
  const rows = await db.resolutionDecisions.where('syncStatus').anyOf('pending', 'deleted').toArray();
  return rows
    .filter((row) => (row.decision as string) !== LEGACY_TASTE)
    .sort((a, b) => a.updatedAt - b.updatedAt);
}

/**
 * Слить серверные решения с локальными.
 *
 * Правило: недосланную локальную правку (pending/deleted) сервер НЕ перетирает —
 * иначе офлайн-решение исчезло бы при следующей загрузке. Остальное приводится
 * к серверу: новые строки добавляются, исчезнувшие с сервера synced-строки
 * удаляются.
 */
export async function mergeServerDecisions(server: ResolutionDecisionDto[]): Promise<void> {
  await db.transaction('rw', db.resolutionDecisions, async () => {
    const local = await db.resolutionDecisions.toArray();
    const localByKey = new Map(local.map((row) => [`${row.nameNorm}\u0000${row.decision}`, row]));
    const serverKeys = new Set<string>();
    for (const row of server) {
      // старые серверные решения TASTE клиенту больше не нужны: «по вкусу» = 0
      if ((row.decision as string) === LEGACY_TASTE) continue;
      const key = `${row.nameNorm}\u0000${row.decision}`;
      serverKeys.add(key);
      const existing = localByKey.get(key);
      if (existing && existing.syncStatus !== 'synced') continue;
      const parsed = row.updatedAt ? Date.parse(row.updatedAt) : Number.NaN;
      await db.resolutionDecisions.put({
        nameNorm: row.nameNorm,
        decision: row.decision,
        externalName: row.externalName,
        updatedAt: Number.isFinite(parsed) ? parsed : Date.now(),
        syncStatus: 'synced',
      });
    }
    for (const row of local) {
      if (row.syncStatus === 'synced' && !serverKeys.has(`${row.nameNorm}\u0000${row.decision}`)) {
        await db.resolutionDecisions.delete([row.nameNorm, row.decision]);
      }
    }
  });
}

/**
 * Одноразовый перенос старых localStorage-ключей в локальную БД.
 *
 * Ключи удаляются только после успешной записи, поэтому повтор безопасен.
 * @returns сколько названий перенесено
 */
export async function migrateLegacyDecisionKeys(keys: string[]): Promise<number> {
  let moved = 0;
  for (const key of keys) {
    let raw: string | null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      raw = null;
    }
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      // «по вкусу» больше не состояние (k2484): старый ключ просто чистим,
      // решение читается как 0 и никуда не переносится.
      if (key.includes('taste')) {
        localStorage.removeItem(key);
        continue;
      }
      const decision: ResolutionDecisionKind = 'DEFERRED';
      for (const nameNorm of parsed) {
        if (typeof nameNorm !== 'string' || !nameNorm) continue;
        await saveLocalDecision(nameNorm, nameNorm, decision, 'pending');
        moved += 1;
      }
      localStorage.removeItem(key);
    } catch {
      // битые данные: не переносим и не удаляем
    }
  }
  return moved;
}

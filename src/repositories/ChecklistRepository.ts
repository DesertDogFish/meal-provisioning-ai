import { db } from '../db/indexedDb';
import type { ChecklistActualRow, ChecklistBoughtRow, DirtyFlagRow } from '../db/schema';
import type { ChecklistActual } from '../utils/tripStaging';

/**
 * Задача offline-storage-unify (tasks/offline-storage-unify.md), подзадача 3.
 *
 * Слой доступа к новой Dexie-схеме (v2) для данных «взято» и факт. количества.
 *
 * <b>Главное требование — паритет семантики</b> с функциями из `tripStaging.ts`,
 * чтобы вызывающий код не пришлось переписывать дважды:
 * <ul>
 *   <li>`loadBought` возвращает {@code Set<string>} — ровно как localStorage-версия;</li>
 *   <li>`setBought` принимает {@code Set<string>} и пишет целиком (замена, а не merge);</li>
 *   <li>{@code setActualQty} НЕ сохраняет значение, если {@code amount <= 0}
 *       или пустая единица — это удаление, а не запись нуля (воспроизводит
 *       поведение оригинала, где нулевой факт означает «не задано»).</li>
 * </ul>
 *
 * Сейчас этот слой **не подключён к экранам** намеренно: правило задачи
 * «сначала инфраструктура, потом данные». Пока параллельно работает
 * проверенный localStorage-путь, и переключать владельца без отдельного шага
 * нельзя — иначе два писателя на один тип данных.
 */
export const CHECKLIST_SCOPES = ['bought', 'actualQty'] as const;
export type ChecklistScope = typeof CHECKLIST_SCOPES[number];

export const ChecklistRepository = {
  // ---------- «взято» ----------

  /** Все отмеченные «взято» для похода. Пустой Set, если ничего нет. */
  async loadBought(tripId: string): Promise<Set<string>> {
    const rows = await db.checklistBought.where('tripId').equals(tripId).toArray();
    return new Set(rows.filter((r) => r.taken).map((r) => r.key));
  },

  /**
   * Полная замена набора «взято» для похода.
   *
   * ВАЖНО: это замена целиком (как `writeJson` в localStorage-версии), а не
   * merge. Иначе снятая галочка не исчезла бы из базы.
   */
  async setBought(tripId: string, next: Set<string>): Promise<void> {
    const now = Date.now();
    await db.transaction('rw', db.checklistBought, async () => {
      const existing = await db.checklistBought.where('tripId').equals(tripId).toArray();
      const toDelete = existing.filter((r) => !next.has(r.key)).map((r) => [r.tripId, r.key] as [string, string]);
      if (toDelete.length) await db.checklistBought.bulkDelete(toDelete);
      const rows: ChecklistBoughtRow[] = [...next].map((key) => ({
        tripId,
        key,
        taken: true,
        updatedAt: now,
      }));
      if (rows.length) await db.checklistBought.bulkPut(rows);
    });
  },

  // ---------- факт. количество ----------

  /** Факт по походу: {ingredientId: {amount, unit}}. */
  async loadActualQty(tripId: string): Promise<Record<string, ChecklistActual>> {
    const rows = await db.checklistActual.where('tripId').equals(tripId).toArray();
    const out: Record<string, ChecklistActual> = {};
    for (const r of rows) {
      if (typeof r.qty === 'number' && r.qty > 0) {
        // unit хранится в отдельном поле строки (см. ниже) — здесь совместимость:
        // старые записи без unit читаются как пустая единица, как в оригинале.
        out[r.key] = { amount: r.qty, unit: (r as ChecklistActualRow & { unit?: string }).unit ?? '' };
      }
    }
    return out;
  },

  /**
   * Записать/удалить факт по одному продукту.
   *
   * Паритет с `setActualQty`: значение с `amount <= 0` или пустой единицей
   * означает УДАЛЕНИЕ записи, а не сохранение нуля.
   */
  async setActualQty(tripId: string, ingredientId: string, value: ChecklistActual | null): Promise<void> {
    const key: [string, string] = [tripId, ingredientId];
    if (value == null || !(value.amount > 0) || !value.unit) {
      await db.checklistActual.delete(key);
      return;
    }
    const row: ChecklistActualRow & { unit?: string } = {
      tripId,
      key: ingredientId,
      qty: value.amount,
      updatedAt: Date.now(),
      unit: value.unit,
    };
    await db.checklistActual.put(row);
  },

  // ---------- флаги «не дослано» ----------

  async isDirty(tripId: string, scope: ChecklistScope): Promise<boolean> {
    const row = await db.dirtyFlags.get([tripId, scope]);
    return row?.dirty === true;
  },

  /**
   * k1718: все не досланные области («взято»/факт) по всем походам.
   *
   * Нужен счётчику баннера: dirty-флаг — единственный признак «не дослано» у
   * канала отметок и факта, у которого может не быть записи в очереди синка.
   * Читаем `toArray()` с фильтром, а не индекс `dirty`: IndexedDB не индексирует
   * boolean, и запрос по индексу ничего бы не вернул. Таблица маленькая
   * (по строке на поход и область), поэтому полный проход дешевле миграции.
   */
  async listDirty(): Promise<Array<{ tripId: string; scope: ChecklistScope }>> {
    // Не открываем базу ради счётчика: если IndexedDB ещё не поднята (или её
    // нет вовсе), открытие может ждать бесконечно и повесить синк/баннер.
    // Память текущей сессии покрывает свежие правки, а после reload базу
    // открывает гидратация экрана похода (hydrateChecklist).
    if (!db.isOpen()) return [];
    const rows = await db.dirtyFlags.toArray();
    const out: Array<{ tripId: string; scope: ChecklistScope }> = [];
    for (const row of rows) {
      if (row.dirty !== true) continue;
      // scope в строке — свободная строка (схема Dexie); неизвестное значение
      // не считаем, чтобы счётчик не показывал правку, которую некому дослать.
      const scope = CHECKLIST_SCOPES.find((s) => s === row.scope);
      if (scope) out.push({ tripId: row.tripId, scope });
    }
    return out;
  },

  async markDirty(tripId: string, scope: ChecklistScope, dirty = true): Promise<void> {
    const row: DirtyFlagRow = { tripId, scope, dirty, updatedAt: Date.now() };
    await db.dirtyFlags.put(row);
  },

  /** Сбросить всё состояние похода (при выходе/удалении). */
  async forgetTrip(tripId: string): Promise<void> {
    await db.transaction('rw', db.checklistBought, db.checklistActual, db.dirtyFlags, async () => {
      await db.checklistBought.where('tripId').equals(tripId).delete();
      await db.checklistActual.where('tripId').equals(tripId).delete();
      await db.dirtyFlags.where('tripId').equals(tripId).delete();
    });
  },
};

export default ChecklistRepository;

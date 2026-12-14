import { getProfile } from '../db/authStorage';
import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';

/**
 * k2926: любимые блюда во фронте.
 *
 * Модель избранного одна на всё приложение, а не useState в каждом экране:
 * источник правды — таблица Dexie `recipeFavorites` плюс очередь синка.
 * Экран читает отметку из неё, клик пишет в неё и ставит операцию в очередь;
 * прямой `api.put` из компонента запрещён (владелец: «всё через слой
 * синхронизации»).
 *
 * Почему отдельная таблица, а не поле LocalRecipe: каталог общий и его
 * перезаписывает catalogSync, а отметка личная и оптимистичная. Адрес
 * [userId+recipeId] совпадает с ключом recipe_favorites на сервере.
 */

/** Профиль в Dexie: приходит из GET /auth/me и переживает очистку localStorage. */
interface CachedProfile {
  id?: string | number;
}

/** Пользователь ещё не загружен (первый кадр офлайн-старта): не смешиваем ни с кем. */
const UNKNOWN_USER = 'local';

const isFavoriteAction = (action: string): boolean =>
  action === 'favorite' || action === 'unfavorite';

/** id текущего пользователя для адресации отметок; без профиля — локальный адрес. */
async function currentUserId(): Promise<string> {
  try {
    const profile = await getProfile<CachedProfile>();
    const id = profile?.id;
    return id == null || String(id).trim() === '' ? UNKNOWN_USER : String(id);
  } catch {
    // Сломанная/закрытая база не должна ронять экран из-за отметки.
    return UNKNOWN_USER;
  }
}

/** Набор id любимых блюд текущего пользователя. Никогда не бросает. */
export async function readFavoriteIds(): Promise<Set<string>> {
  try {
    const userId = await currentUserId();
    const rows = await db.recipeFavorites.where('userId').equals(userId).toArray();
    return new Set(rows.filter((row) => row.favorite).map((row) => row.recipeId));
  } catch {
    return new Set();
  }
}

/** Есть ли по блюду недосланная операция (для приглушения/спиннера в UI). */
export async function isFavoritePending(recipeId: string): Promise<boolean> {
  const items = await syncQueue.getAll();
  return items.some((item) => item.entityType === 'recipe'
    && String(item.entityId) === String(recipeId)
    && isFavoriteAction(item.action));
}

/**
 * Переключить отметку: сначала кэш (UI краснеет сразу и офлайн), затем очередь.
 *
 * Повтор по тому же блюду схлопывается в ОДНУ операцию: противоположная
 * недосланная запись снимается перед постановкой новой. Так двойной клик не
 * отправляет «поставить, снять» двумя запросами.
 */
export async function toggleLocalFavorite(recipeId: string, next: boolean): Promise<void> {
  const id = String(recipeId);
  const userId = await currentUserId();
  await db.recipeFavorites.put({ userId, recipeId: id, favorite: next, updatedAt: Date.now() });

  const pending = await syncQueue.getAll();
  for (const item of pending) {
    if (item.entityType === 'recipe' && String(item.entityId) === id && isFavoriteAction(item.action)) {
      await syncQueue.remove(item.id);
    }
  }

  await syncQueue.enqueue({
    entityType: 'recipe',
    entityId: id,
    // Метод разный (PUT/DELETE), поэтому и действия два — маршруты в syncRoutes.
    action: next ? 'favorite' : 'unfavorite',
    payload: {},
  });
}

/**
 * Сверить локальные отметки с серверным каталогом после успешного GET.
 *
 * Недосланная правка важнее серверного снимка: её не перетираем, иначе сердце
 * «отвалится» пока операция ждёт сети. Остальные строки приводим к ответу
 * сервера (true пишем, false удаляем) — так офлайн-фильтр совпадает с онлайном.
 */
export async function reconcileFavorites(
  serverRecipes: Array<{ id: string | number; favorite?: boolean }>,
): Promise<void> {
  const userId = await currentUserId();
  const pending = new Set(
    (await syncQueue.getAll())
      .filter((item) => item.entityType === 'recipe' && isFavoriteAction(item.action))
      .map((item) => String(item.entityId)),
  );
  for (const recipe of serverRecipes) {
    const id = String(recipe.id);
    if (pending.has(id)) continue;
    if (recipe.favorite === true) {
      await db.recipeFavorites.put({ userId, recipeId: id, favorite: true, updatedAt: Date.now() });
    } else {
      await db.recipeFavorites.delete([userId, id]);
    }
  }
}

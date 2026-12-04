import { networkMonitor } from '../sync/NetworkMonitor';
import { OfflineProductRepository } from '../repositories/OfflineProductRepository';
import { OnlineProductRepository } from '../repositories/OnlineProductRepository';
import { OfflineRecipeRepository } from '../repositories/OfflineRecipeRepository';
import { OnlineRecipeRepository } from '../repositories/OnlineRecipeRepository';
import { OfflineTripRepository } from '../repositories/OfflineTripRepository';
import { OnlineTripRepository } from '../repositories/OnlineTripRepository';

import type { IRepository } from './IRepository';
import type { LocalProduct, LocalRecipe, LocalTrip } from '../db/schema';

/**
 * Задача offline-first-mobile, подзадача 4: выбор online/offline РЕАКТИВНЫЙ.
 *
 * БЫЛО (и это баг сам по себе): объект `repositories` вычислялся один раз при
 * импорте модуля — `isOfflineMode()` читал `networkMonitor.isOnline()` в момент
 * загрузки JS. Дальше режим не менялся никогда: пользователь терял сеть и
 * продолжал ходить в Online*-репозитории (ошибки), а вернув сеть — оставался
 * в Offline*-репозиториях.
 *
 * СТАЛО: `getRepositories()` выбирает реализации ПРИ КАЖДОМ ВЫЗОВЕ по текущему
 * состоянию сети. Экземпляры кэшируются (они не хранят состояния), поэтому
 * это не аллокация на страницу.
 */

const offlineEnabled = import.meta.env.VITE_OFFLINE_ENABLED === 'true';

/** Текущий режим. Пересчитывается каждый раз — не кэшируется. */
export function isOfflineMode(): boolean {
  return offlineEnabled && !networkMonitor.isOnline();
}

const offlineProducts = new OfflineProductRepository();
const onlineProducts = new OnlineProductRepository();
const offlineRecipes = new OfflineRecipeRepository();
const onlineRecipes = new OnlineRecipeRepository();
const offlineTrips = new OfflineTripRepository();
const onlineTrips = new OnlineTripRepository();

export interface Repositories {
  products: IRepository<LocalProduct>;
  recipes: IRepository<LocalRecipe>;
  trips: IRepository<LocalTrip>;
}

/**
 * Получить набор репозиториев под текущее состояние сети.
 *
 * Имя `getRepositories` (а не константа `repositories`) — намеренно: константа
 * провоцирует `import { repositories }` и тем самым возвращает ту же ошибку
 * «режим застыл при импорте». Функция заставляет вызвать её в момент нужды.
 */
export function getRepositories(): Repositories {
  const offline = isOfflineMode();
  return {
    products: offline ? offlineProducts : onlineProducts,
    recipes: offline ? offlineRecipes : onlineRecipes,
    trips: offline ? offlineTrips : onlineTrips,
  };
}

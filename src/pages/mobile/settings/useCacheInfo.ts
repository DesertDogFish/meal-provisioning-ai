import { useEffect, useState } from 'react';

import { db } from '../../../db/indexedDb';

export interface CacheInfo {
  recipes: number;
  products: number;
  /** Объём origin по `navigator.storage.estimate()`; null — API недоступен. */
  mb: number | null;
}

/**
 * Кэш каталога для мобильных «Настроек»: реальные числа из IndexedDB
 * (`db.recipes`, `db.products`) и оценка занятого места браузера.
 * Демо-числа макета (418/180/24 МБ) не подставляются.
 */
export function useCacheInfo(): { info: CacheInfo | null; reload: () => void } {
  const [info, setInfo] = useState<CacheInfo | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [recipes, products] = await Promise.all([db.recipes.count(), db.products.count()]);
      let mb: number | null = null;
      try {
        const estimate = await navigator.storage?.estimate?.();
        if (estimate?.usage != null) mb = Math.round(estimate.usage / (1024 * 1024));
      } catch { /* приватный режим / API нет — объём не показываем */ }
      if (alive) setInfo({ recipes, products, mb });
    })().catch(() => {
      if (alive) setInfo({ recipes: 0, products: 0, mb: null });
    });
    return () => { alive = false; };
  }, [tick]);

  return { info, reload: () => setTick((n) => n + 1) };
}

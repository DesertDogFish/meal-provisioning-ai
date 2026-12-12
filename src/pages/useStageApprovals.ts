/**
 * Переход вперёд по стадиям похода = подтверждение пройденной части (k1647, срез 2).
 *
 * Вынесено из `useTripDetail.tsx` (R8, задача k1687): хук разросся до 949 строк, а этот
 * блок — законченная ответственность «проставить menuApproved/shoppingApproved на сервере,
 * когда менеджер перешёл вперёд». К остальному хуку он относится только через `api`,
 * `setTrip` (обновить флаги), `showError` (сообщить о сбое) и текущую стадию.
 *
 * Инварианты (перенесены как есть, поведение не менялось):
 * - кнопок подтверждения нет: сам переход вперёд и есть подтверждение;
 * - POST-эндпоинты toggle, поэтому зовём их ТОЛЬКО когда флаг снят — иначе «лишний»
 *   approve снял бы подтверждение;
 * - прыжок ①→③ требует двух POST подряд (закупку бэкенд не подтвердит до меню, 409),
 *   поэтому запросы идут цепочкой, а не параллельно;
 * - локальный флаг может разойтись с сервером (`approvalsStale`): пока состояние
 *   сомнительное, «локально true» НЕ основание пропускать POST;
 * - нет сети — переход не блокируем, флаг выставится при следующем переходе вперёд.
 */
import { useRef } from 'react';

import { api } from '../api/client';
import type { Trip } from '../types/tripDetail';

export type TripStage = 'menu' | 'shopping' | 'store' | 'checks' | 'ready';

export const STAGE_ORDER: Record<TripStage, number> = {
  menu: 0,
  shopping: 1,
  store: 2,
  checks: 3,
  ready: 4,
};

interface Options {
  /** Текущий поход; null — данные ещё не пришли, переход подтверждать нечем. */
  trip: Trip | null;
  /** Обновить флаги подтверждения в состоянии хука. */
  setTrip: React.Dispatch<React.SetStateAction<Trip | null>>;
  /** Сообщить о неудачном подтверждении (тост хука). */
  showError: (message: string) => void;
}

export function useStageApprovals({ trip, setTrip, showError }: Options) {
  const tripRef = useRef<Trip | null>(null);
  tripRef.current = trip;
  // Прыжок ①→③ требует двух POST подряд: закупку бэкенд не подтвердит до меню
  // (409), поэтому запросы идут цепочкой, а не параллельно.
  const approvals = useRef<Promise<void>>(Promise.resolve());
  // P2 (ревью k1647): локальные флаги могут разойтись с сервером — перечитка
  // после правки не удалась (502 прокси) или флаг сняла другая вкладка. Пока
  // состояние stale, «локально true» НЕ основание пропускать POST.
  const approvalsStale = useRef(false);

  /**
   * Успешная правка меню/закупки снимает подтверждение на сервере (k1681) —
   * сбрасываем и локальные флаги, чтобы следующий переход вперёд гарантированно
   * отправил POST, даже если фоновая перечитка не удалась.
   */
  const invalidateApprovals = () => {
    approvalsStale.current = true;
    setTrip((prev) => (prev ? { ...prev, menuApproved: false, shoppingApproved: false } : prev));
  };

  const postApproval = async (kind: 'menu' | 'shopping') => {
    const current = tripRef.current;
    if (!current) return;
    const flagOf = (t: Trip | null) => (kind === 'menu' ? t?.menuApproved === true : t?.shoppingApproved === true);
    // Локально подтверждено и состояние не вызывает сомнений — POST не нужен.
    if (flagOf(current) && !approvalsStale.current) return;
    // Без сети переход не блокируем: флаг выставится при следующем переходе вперёд.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const post = () => api.post<Trip>(`/trips/${current.id}/${kind}-approval`, {});
    try {
      let resp = await post();
      let approved = kind === 'menu' ? resp?.menuApproved === true : resp?.shoppingApproved === true;
      // POST — toggle. Если локальный флаг разошёлся с сервером, первый вызов
      // мог СНЯТЬ подтверждение — повторный ставит его. Гарантия: заканчиваем
      // со флагом true или не трогаем поход вовсе.
      if (!approved) {
        resp = await post();
        approved = kind === 'menu' ? resp?.menuApproved === true : resp?.shoppingApproved === true;
      }
      approvalsStale.current = false;
      if (!approved) return;
      setTrip((prev) => {
        if (!prev || String(prev.id) !== String(current.id)) return prev; // поход уже сменился
        return kind === 'menu' ? { ...prev, menuApproved: true } : { ...prev, shoppingApproved: true };
      });
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      console.error('Failed to auto-approve stage transition:', err);
      showError(e?.error?.detail || e?.detail || 'Не удалось отметить переход — повторится при следующем переходе вперёд');
    }
  };

  /** Переход вперёд = подтверждение пройденной части; назад флаги не трогаем. */
  const confirmTransition = (target: TripStage, current: TripStage) => {
    if (!tripRef.current || STAGE_ORDER[target] <= STAGE_ORDER[current]) return;
    const needsMenu = STAGE_ORDER[target] >= STAGE_ORDER.shopping;
    const needsShopping = STAGE_ORDER[target] >= STAGE_ORDER.store;
    approvals.current = approvals.current
      .then(async () => {
        if (needsMenu) await postApproval('menu');
        if (needsShopping) await postApproval('shopping');
      })
      .catch(() => undefined);
  };

  // k1687: флаг расхождения «локальные флаги ≠ сервер» живёт здесь, но его
  // переключает и загрузка данных хука: сервер ответил свежим походом — снять,
  // перечитка упала — поднять. Отдаём ref наружу, а не дублируем состояние.
  return { invalidateApprovals, confirmTransition, approvalsStale };
}
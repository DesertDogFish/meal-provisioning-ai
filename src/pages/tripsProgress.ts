/**
 * k1687 (R8): прогресс карточек списка походов - вынесено из TripsPage.tsx.
 *
 * Гидрация «взято» с ограниченной параллельностью и сборка progress-объекта
 * по единой готовности (utils/readiness).
 */
import { STAGES, type StageId } from '../components/StageTabBar';
import type { Trip, TripDay } from '../types/tripDetail';
import { earliestOpenStage, tripReadiness, workflowProgress, workflowProgressFill } from '../utils/readiness';
import { BOUGHT_SYNC_SOFT_TIMEOUT_MS, loadBought, refreshBoughtFromServer } from '../utils/tripStaging';

/**
 * cleanup-п.8: список походов без N+1 — прогресс карточек приходит В ОТВЕТЕ
 * списка (один запрос GET /trips), клиент лишь накладывает отметки «взято» и
 * уточняет shopping → store. Готовность — та же utils/readiness, что на
 * странице похода.
 *
 * KB-15: отметки «взято» теперь серверные; локальный стейдж — только кэш
 * (см. loadData: гидрация параллельно после отрисовки списка).
 */
/**
 * KB-15: сколько гидраций «взято» держим в полёте одновременно. Список может
 * содержать десятки походов — выпускать все GET сразу значит упираться в
 * браузерный лимит соединений и душить сам список (GET /trips идёт первым, но
 * дальше вкладки/модалки конкурируют за те же сокеты).
 */
export const BOUGHT_HYDRATE_CONCURRENCY = 4;

/**
 * Гидрация отметок «взято» с ограниченной параллельностью (≤4): те же
 * BOUGHT_SYNC_SOFT_TIMEOUT_MS на каждый поход, без новых сетевых вызовов —
 * по одному лёгкому GET /trips/:id/checklist-bought на показанный поход.
 */
export async function hydrateBoughtBounded(tripIds: string[]): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tripIds.length) {
      const tripId = tripIds[next++];
      await refreshBoughtFromServer(tripId, { timeoutMs: BOUGHT_SYNC_SOFT_TIMEOUT_MS }).catch(() => null);
    }
  };
  const workers = Math.min(BOUGHT_HYDRATE_CONCURRENCY, tripIds.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
}

/**
 * Владелец 10.12.2026: полоса карточки — ПРО ВОРКФЛОУ (5 этапов), поэтому
 * подпись «куплено N %» врала (полоса — не доля закупки). Подпись мобильной
 * карточки: текущий этап + «куплено B из T» (факты из того же progress-объекта,
 * как на десктопной карточке). Числа берутся из STAGES — один источник с баром.
 */
export const STAGE_META: Record<string, { num: number; label: string }> = Object.fromEntries(
  STAGES.map((s) => [s.id, { num: s.num, label: s.label }]),
);

export function buildProgressMap(tripsData: Trip[]): Record<string, TripProgress> {
  const next: Record<string, TripProgress> = {};
  for (const trip of tripsData) {
    const p = trip.progress;
    if (!p) continue; // best effort: карточка без строки этапа (как при ошибке расчёта раньше)
    const bought = loadBought(trip.id).size;
    const checklistTotal = p.checklistTotal ?? 0;
    const facts = p.facts ?? 0;
    const factsTotal = p.factsTotal ?? checklistTotal;
    const meals = p.meals ?? (trip.days?.reduce((a: number, d: TripDay) => a + (d.meals?.length || 0), 0) || 0);
    const rfacts = {
      mealsCount: meals, checklistTotal, boughtCount: bought, factCount: facts, checksTotal: factsTotal,
      // k1647: ручного утверждения в готовности нет — переход ставит флаг сам.
    };
    const readiness = tripReadiness(rfacts);
    // bugs-trip-list п.3: этап — по самой ранней незакрытой части воркфлоу
    // (utils/readiness, единый источник), а не «по нарастающей»: введённые чеки
    // при незакрытой закупке/магазине больше не рисуют заполненную полосу.
    const stage: StageId = earliestOpenStage(readiness, { checklistTotal });
    let done: number;
    let total: number;
    if (stage === 'menu') {
      // transparency-п.6: знаменатель «days×3» (норма «3 приёма в день») —
      // выдуманный: у этапа ① нет реального знаменателя. Готовность ① = «меню
      // собрано» (≥1 приём, как в utils/readiness); карточка показывает
      // «N приёмов» БЕЗ процентной полосы (полоса — только у ②③④).
      done = meals; total = 0;
    } else if (stage === 'shopping') {
      done = 0; total = 0;
    } else if (stage === 'store') {
      done = bought; total = checklistTotal;
    } else {
      done = facts; total = factsTotal;
    }
    next[trip.id] = {
      stage,
      ready: readiness.ready,
      // redesign п.4: полоса = 5 равных сегментов (единый источник readiness)
      fill: workflowProgressFill(workflowProgress(readiness, rfacts)),
      done, total,
      totalCost: p.totalCost ?? 0,
      costPerPerson: p.costPerPerson ?? 0,
      meals, bought, checklistTotal, facts,
    };
  }
  return next;
}

/**
 * Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 4): карточка похода
 * в списке — ЦЕЛИКОМ тап (открывает поход на текущем этапе), правка и удаление —
 * в kebab-меню (случайное удаление исключено); на карточке — строка прогресса
 * «этап · взято N/M · сумма» из единой готовности (utils/readiness через
 * deriveTripView — те же цифры, что на странице похода, дублей расчёта нет).
 */
export interface TripProgress {
  stage: StageId;
  ready: boolean;
  /** redesign п.4: заполненность полосы воркфлоу (0..1, 5 равных сегментов) */
  fill: number;
  /** числитель прогресса этапа (взято / приёмы / чеки) */
  done: number;
  /** знаменатель прогресса этапа */
  total: number;
  totalCost: number;
  costPerPerson: number;
  meals: number;
  bought: number;
  checklistTotal: number;
  facts: number;
}

/**
 * Fix-3 (список 26.10, п.2 «сквозная понятность»): готовность похода по цепочке
 * этапов «① Меню → ② Проверка → ③ Магазин → ④ Чеки и итог» (redesign п.1).
 * Чистая функция —
 * страницу читает только факты:
 * есть ли приёмы, сколько позиций чеклиста отмечено «взято», сколько фактических
 * цен введено. Никаких денег/ккал здесь не считается (AGENTS §9).
 */

export interface ReadinessFacts {
  /** число приёмов пищи во всём походе */
  mealsCount: number;
  /** позиций в чеклисте закупки (без исключённых) */
  checklistTotal: number;
  /** из них отмечено «взято» */
  boughtCount: number;
  /** сколько позиций получили фактическую цену (чек) */
  factCount: number;
  /**
   * Fix-4 (п.11): сколько позиций НУЖНО оплатить, чтобы чек считался введённым —
   * знаменатель «введено X из Y». По умолчанию = checklistTotal.
   */
  checksTotal?: number;
  /**
   * trip-workflow-redesign п.4 / k1647: меню этапа ① — НЕ ручное утверждение.
   * С среза 2 подтверждение ставится самим переходом вперёд
   * (`useTripDetail.setActiveTab` → POST /menu-approval), поэтому готовность
   * этапа считается по факту сборки меню (есть приёмы), а не по флагу.
   */
  // menuApproved удалён: ручного утверждения в модели больше нет.
  /**
   * k1679: сохранённая «общая сумма чека» (₽). Если задана, этап ④ «Чеки»
   * закрыт целиком (это полноценный факт, а не детализация по позициям).
   */
  checksGrandTotal?: number | null;
}

export type StepState = 'done' | 'partial' | 'none';

export interface TripReadiness {
  menu: StepState;
  /**
   * transparency-п.1: шаг readiness «shopping» переименован в `store` — он считает
   * «взято N из M» по чеклисту, а это этап ③ «Магазин», не этап ② «Проверка»
   * (этап ② готов, когда в списке есть позиции — `checklistTotal > 0`).
   */
  store: StepState;
  checks: StepState;
  /** вся цепочка закрыта — поход «готов» */
  ready: boolean;
  /** можно ли вводить чек (Fix-3: не раньше, чем что-то куплено по чеклисту) */
  canEnterCheck: boolean;
}

export function tripReadiness(f: ReadinessFacts): TripReadiness {
  // k1647: ① считается пройденным по факту сборки меню, а не по ручному
  // утверждению: переход вперёд сам ставит флаг (срез 2), поэтому независимой
  // «отметки утверждения» в готовности нет. Открытая проблема меню = оно пусто.
  const menu: StepState = f.mealsCount > 0 ? 'done' : 'none';
  const store: StepState =
    f.checklistTotal === 0 ? 'none'
    : f.boughtCount >= f.checklistTotal ? 'done'
    : f.boughtCount > 0 ? 'partial'
    : 'none';
  const checksTotal = f.checksTotal ?? f.checklistTotal;
  // k1679: сохранённая «общая сумма чека» — полноценный факт: этап ④ закрыт,
  // даже если построчных чеков нет (иначе зелёный этап не загорался после
  // ввода общей суммы — жалоба владельца 10.12.2026).
  const grandChecks = f.checksGrandTotal != null && f.checksGrandTotal > 0;
  const checks: StepState =
    grandChecks ? 'done'
    : f.factCount === 0 ? 'none'
    : checksTotal > 0 && f.factCount >= checksTotal ? 'done'
    : 'partial';
  return {
    menu,
    store,
    checks,
    ready: menu === 'done' && store === 'done' && checks === 'done',
    // чек вводим, только когда закупка подтверждена хоть чем-то (п.2)
    canEnterCheck: f.boughtCount > 0,
  };
}

/**
 * bugs-trip-list п.3: id этапов воркфлоу (совпадает со StageId StageTabBar).
 */
export type WorkflowStage = 'menu' | 'shopping' | 'store' | 'checks' | 'ready'; // ready — redesign п.5

/**
 * Текущий этап похода = САМАЯ РАННЯЯ незакрытая часть воркфлоу (R8: единый
 * источник для списка походов и страницы похода, чтобы не разъезжались).
 * Раньше TripsPage выбирал этап «по нарастающей» (самому продвинутому признаку),
 * из-за чего введённые чеки при незакрытой закупке рисовали заполненную полосу.
 *
 * menu не готов → ①; иначе чеклист пуст → ②; иначе не всё взято → ③;
 * иначе → ④ (и «вводятся», и «готово» — финальный этап).
 */
export function earliestOpenStage(r: TripReadiness, f: Pick<ReadinessFacts, 'checklistTotal'>): WorkflowStage {
  if (r.menu !== 'done') return 'menu';
  if (f.checklistTotal === 0) return 'shopping';
  if (r.store !== 'done') return 'store';
  if (r.checks !== 'done') return 'checks';
  return 'ready'; // redesign п.5: вся цепочка закрыта → этап ⑤
}

/**
 * trip-workflow-redesign п.4: прогресс-бар воркфлоу = 5 РАВНЫХ сегментов
 * (① Меню → ② Проверка → ③ Магазин → ④ Чеки → ⑤ Готов), заполненность каждого 0..1:
 * ① menu done → 1, пусто → 0 (та же готовность, что в tripReadiness —
 *    выдуманного знаменателя «10 блюд» и ручного утверждения больше нет);
 * ② позиции есть/нет; ③ bought/total; ④ facts/total; ⑤ готов/нет.
 * Инвариант: готовый поход (readiness.ready) = полоса ровно 100 %.
 * Единый источник для карточки списка и страницы похода (R8).
 */
export interface ProgressSegment {
  id: WorkflowStage | 'ready';
  fill: number;
}

export function workflowProgress(r: TripReadiness, f: ReadinessFacts): ProgressSegment[] {
  const checksTotal = f.checksTotal ?? f.checklistTotal;
  // Инвариант «готов = 100 %» — явной проверкой, а не побочным эффектом формул:
  // иначе будущая правка любого сегмента оставит готовый поход на 82 %.
  if (r.ready) {
    return [
      { id: 'menu', fill: 1 },
      { id: 'shopping', fill: 1 },
      { id: 'store', fill: 1 },
      { id: 'checks', fill: 1 },
      { id: 'ready', fill: 1 },
    ];
  }
  return [
    // ① — по готовности меню из tripReadiness (собрано/пусто).
    { id: 'menu', fill: r.menu === 'done' ? 1 : 0 },
    { id: 'shopping', fill: f.checklistTotal > 0 ? 1 : 0 },
    { id: 'store', fill: f.checklistTotal === 0 ? 0 : Math.min(1, f.boughtCount / f.checklistTotal) },
    // k1679: общая сумма чека = все чеки введены (иначе полоса не доходила до 100 %).
    { id: 'checks', fill: r.checks === 'done' ? 1 : checksTotal === 0 ? 0 : Math.min(1, f.factCount / checksTotal) },
    { id: 'ready', fill: r.ready ? 1 : 0 },
  ];
}

/** Итоговая заполненность полосы = среднее по 5 равным сегментам (0..1). */
export function workflowProgressFill(segments: ProgressSegment[]): number {
  return segments.reduce((a, s) => a + s.fill, 0) / segments.length;
}

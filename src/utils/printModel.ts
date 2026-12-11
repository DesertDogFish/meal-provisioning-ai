/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.6): модель печатного
 * документа — ЧИСТЫЙ маппинг общих view-моделей `deriveTripView` в строки
 * печати. Раньше TripPrintPage сам считал сырыми калькуляторами
 * (calculateShoppingList / calculateDayShopping / calculatePersonSummary),
 * игнорируя часть пайплайна (серверные оверрайды, серверные исключения) —
 * суммы печати могли разъезжаться с этапом ② и отчётом. Теперь печать,
 * страница похода, этап ④ и отчёт строятся из ОДНОГО источника; расхождение
 * сумм невозможно по построению (критерий п.6).
 */
import { buildCheckRows, checkTotals, dayPlanFacts } from '../components/ChecksModel';

import { buildChecklist } from './checklist';
import { enteredCheckTotal } from './checkInput';
import type { TripView } from './tripDerived';

export interface PrintShoppingRow {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  totalAmount: number;
  plannedCost?: number;
  /** факт-стоимость позиции (effectiveCost общего пайплайна; без чека = план) */
  actualCost?: number;
  excluded: boolean;
  manual?: boolean;
  /** чек по позиции ВВЕДЁН — план в документе больше не нужен (Fix-6 п.5) */
  hasFact?: boolean;
}

export interface PrintDayRow {
  dayDate: string;
  people: number;
  planned: number;
  actual: number;
  /**
   * k1721: «на человека в день» для печати — считается здесь, рендер только
   * печатает. При введённой общей сумме чека это оценка (см. approx ниже).
   */
  perPersonDay: number;
  /** Значение — оценка по общей сумме чека: печать ставит «≈» и формулу. */
  perPersonDayApprox: boolean;
}

export interface PrintKpi {
  totalPlanned: number;
  totalActual: number;
  perPerson: number;
  perPersonMeal: number;
  personMeals: number;
  realPeople: number;
  /**
   * k1644: ни одного введённого чека — суммы в документе примерные (печать
   * ставит «≈» перед итогом и суммами на человека). Математику итогов не
   * меняет: числа те же, добавлен только признак.
   */
  approx: boolean;
  /**
   * k1721: человеко-дни похода (Σ людей по дням) — знаменатель оценки
   * «на человека в день», когда введена общая сумма чека без деталей.
   */
  personDays: number;
}

export interface PrintModel {
  menu: TripView['menuByDays'];
  shopping: PrintShoppingRow[];
  checklist: TripView['checklist'];
  days: PrintDayRow[];
  kpi: PrintKpi;
  /** k1679: задана общая сумма чека — дневного факта нет, KPI-факт = общая сумма. */
  hasGrandTotal: boolean;
}

/** Минимальная форма похода, нужная маппингу (люди по дням). */
export interface PrintTripPeople {
  defaultPeople: number;
  days?: Array<{ dayDate: string; peopleOverride?: number }>;
}

export function buildPrintModel(trip: PrintTripPeople, view: TripView): PrintModel {
  // Закупка: строки — из общего visibleShopping (видимы исключённые — печать
  // честно перечисляет их в сноске «Исключено из закупки»).
  const shopping: PrintShoppingRow[] = view.visibleShopping.map(item => ({
    ingredientId: String(item.ingredientId),
    ingredientName: item.ingredientName,
    unit: item.unit,
    totalAmount: item.totalAmount,
    plannedCost: item.estimatedCost ?? undefined,
    actualCost: item.effectiveCost,
    excluded: item.excluded,
    manual: (item as { manual?: boolean }).manual,
    hasFact: item.actualUnitPrice != null,
  }));

  // По дням: план — dayPlanFacts; факт дня — по ВВЕДЁННЫМ чекам позиций этого
  // дня (та же база, что у KPI). Пока чеков нет вовсе — плановая оценка (колонка
  // «Факт» тогда не печатается). Иначе «Итого» (100 ₽) спорило с суммой дней (393 ₽).
  // k1679: если задана ОБЩАЯ сумма чека, по дням факта нет (она не раскладывается
  // на позиции) — дневные строки печатают только план, а KPI-факт берётся из
  // moneyTotals (общая сумма). Иначе — как раньше: факт дня по введённым чекам.
  const facts = dayPlanFacts(view);
  const anyFact = view.moneyTotals.priced > 0;
  const hasGrandTotal = view.checksGrandTotal != null;
  const enteredByDay = new Map(view.dayShopping.map(day => [
    day.dayDate,
    day.items
      .filter(i => !i.excluded)
      .reduce((a, i) => a + (enteredCheckTotal(i.actualUnitPrice ?? null, i.totalAmount) ?? 0), 0),
  ]));
  const peopleByDate = new Map(view.menuByDays.map(d => [d.dayDate, d.effectivePeople]));
  const days: PrintDayRow[] = facts.map(f => ({
    dayDate: f.dayDate,
    people: peopleByDate.get(f.dayDate)
      ?? (trip.days ?? []).find(d => d.dayDate === f.dayDate)?.peopleOverride
      ?? trip.defaultPeople,
    planned: f.plannedCost,
    actual: hasGrandTotal || !anyFact ? f.actualCost : (enteredByDay.get(f.dayDate) ?? 0),
    // Заполняется ниже, когда известны человеко-дни всего похода.
    perPersonDay: 0,
    perPersonDayApprox: false,
  }));

  // k1721: при общей сумме чека деталей по продуктам нет, поэтому «на человека
  // в день» — ОЦЕНКА: общая сумма ÷ человеко-дни. Делим в модели, а не в JSX.
  const personDays = days.reduce((a, d) => a + Math.max(1, d.people), 0);
  const perPersonDayEstimate = hasGrandTotal
    ? view.moneyTotals.total / Math.max(1, personDays)
    : null;
  const daysWithPerPerson = days.map(d => ({
    ...d,
    perPersonDay: perPersonDayEstimate
      ?? (anyFact ? d.actual : d.planned) / Math.max(1, d.people),
    perPersonDayApprox: perPersonDayEstimate != null,
  }));

  // KPI: план — из строк чека (инвариант checkTotals); факт — из ЕДИНОЙ суммы
  // страницы (`view.moneyTotals`, та же, что «Итого по чекам» и «Итог»).
  // k1644 (ревью P1-1): раньше totalActual = shoppingTotalFinal, где effectiveCost
  // фолбэчится в план: при чеке 100 ₽ печать показывала «Факт 393 ₽» и perPerson
  // 65 ₽ вместо 17 ₽. Теперь факт/на человека/на приём — от moneyTotals.
  const totals = checkTotals(buildCheckRows(view));
  const totalActual = view.moneyTotals.total;
  const personMeals = view.tripSummary.totalPersonMeals;
  const kpi: PrintKpi = {
    totalPlanned: totals.totalPlanned,
    totalActual,
    perPerson: totalActual / Math.max(1, view.realPeople),
    perPersonMeal: totalActual / Math.max(1, personMeals || 1),
    personMeals,
    realPeople: view.realPeople,
    // k1644: та же единая сумма, что на «② Состав»/«④ Чеки»/«⑤ Итог».
    approx: view.moneyTotals.approx,
    personDays,
  };

  // k1721: исключённые позиции остаются в общем контексте таблицы (с пометкой),
  // поэтому чеклист печати строится по ВСЕМ видимым строкам, а не по included.
  // Категория/фасовка берутся из того же productInfo, что у экранного чеклиста.
  const checklist = buildChecklist(
    view.visibleShopping.map(item => ({
      ingredientId: String(item.ingredientId),
      ingredientName: item.ingredientName,
      unit: item.unit,
      totalAmount: item.totalAmount,
    })),
    view.productInfo,
  );

  return { menu: view.menuByDays, shopping, checklist, days: daysWithPerPerson, kpi, hasGrandTotal };
}

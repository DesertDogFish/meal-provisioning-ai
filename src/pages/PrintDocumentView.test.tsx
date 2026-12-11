/// <reference types="vitest/globals" />
/* eslint-disable no-restricted-syntax -- тест печатного документа: фиксированные цвета для PDF */
/**
 * k1721: печатный документ (PDF-отчёт).
 *
 * RED до фикса: название похода наследовало светлый цвет тёмной темы на белом
 * фоне; исключённые печатались сноской-скопом; «на человека в день» при общей
 * сумме чека молча показывало план. GREEN после: явный цвет шапки, исключённые
 * в таблице с пометкой, «≈» + формула оценки.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import type { MealType } from '../types';
import type { Trip } from '../types/tripDetail';
import type { ChecklistRow } from '../utils/checklist';
import type { PrintDayRow, PrintKpi } from '../utils/printModel';

import PrintDocumentView from './PrintDocumentView';
import type { useTripPrintPage } from './useTripPrintPage';

type Vm = ReturnType<typeof useTripPrintPage>;

const TRIP: Trip = {
  id: 't1', userId: 'u1', name: 'Тестовый поход',
  startDate: '2026-07-01', endDate: '2026-07-02', defaultPeople: 2, days: [],
};

function checklistRow(over: Partial<ChecklistRow> = {}): ChecklistRow {
  return {
    ingredientId: 'i1', name: 'Гречка', unit: 'KG', needed: 1,
    packSize: null, packsToBuy: null, buyAmount: 1, leftover: 0,
    category: 'Крупы', pieceWeightG: null,
    ...over,
  };
}

function shoppingRow(over: Partial<Vm['shopping'][number]> = {}): Vm['shopping'][number] {
  return {
    ingredientId: 'i1', ingredientName: 'Гречка', unit: 'KG', totalAmount: 1,
    plannedCost: 100, actualCost: 100, excluded: false,
    ...over,
  };
}

function kpiFixture(over: Partial<PrintKpi> = {}): PrintKpi {
  return {
    totalPlanned: 0, totalActual: 0, perPerson: 0, perPersonMeal: 0,
    personMeals: 0, realPeople: 1, approx: true, personDays: 0,
    ...over,
  };
}

function dayFixture(over: Partial<PrintDayRow> = {}): PrintDayRow {
  return {
    dayDate: '2026-07-01', people: 2, planned: 100, actual: 100,
    perPersonDay: 50, perPersonDayApprox: false,
    ...over,
  };
}

const MEAL_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Завтрак', LUNCH: 'Обед', DINNER: 'Ужин', SNACK: 'Перекус',
};
const MEAL_STYLE = { bg: '#fff', border: '#ccc', color: '#333' };

function vmFixture(over: Partial<Vm> = {}): Vm {
  const base: Vm = {
    loading: false,
    error: null,
    trip: TRIP,
    menu: [],
    shopping: [],
    checklist: [],
    days: [],
    kpi: kpiFixture(),
    boughtCount: 0,
    boughtKeys: new Set<string>(),
    actualQty: {},
    manualByDay: {},
    tripManual: [],
    id: 't1',
    navigate: () => {},
    included: [],
    anyFact: false,
    allFact: false,
    anyFactKpi: false,
    anyFactDays: false,
    hasGrandTotal: false,
    realPeopleLabel: '2',
    printCols: <colgroup><col /></colgroup>,
    fmtDate: (iso: string) => iso,
    MEAL_LABELS,
    MEAL_PRINT_STYLE: {
      BREAKFAST: MEAL_STYLE, LUNCH: MEAL_STYLE, DINNER: MEAL_STYLE, SNACK: MEAL_STYLE,
    },
  };
  return { ...base, ...over };
}

describe('PrintDocumentView (PDF-отчёт, k1721)', () => {
  it('шапка печатает тёмный текст явным цветом, а не наследует тему', () => {
    render(<PrintDocumentView vm={vmFixture()} />);

    expect(screen.getByTestId('print-header')).toHaveStyle({ color: '#10202b' });
  });

  it('исключённая позиция остаётся в таблице с пометкой «исключено»', () => {
    render(<PrintDocumentView vm={vmFixture({
      checklist: [{ category: 'Мясо', rows: [checklistRow({ ingredientId: 'i2', name: 'Тушёнка', unit: 'PCS' })] }],
      shopping: [shoppingRow({ ingredientId: 'i2', ingredientName: 'Тушёнка', unit: 'PCS', excluded: true })],
    })} />);

    expect(screen.getByText('Тушёнка')).toBeTruthy();
    expect(screen.getByText('исключено')).toBeTruthy();
  });

  it('общая сумма чека без деталей: «на человека в день» с «≈» и формулой оценки', () => {
    render(<PrintDocumentView vm={vmFixture({
      days: [dayFixture({ perPersonDay: 120, perPersonDayApprox: true })],
      kpi: kpiFixture({ totalActual: 480, personDays: 4 }),
    })} />);

    expect(screen.getByText(/≈\s*120/)).toBeTruthy();
    const hint = screen.getByTestId('print-per-person-day-hint');
    expect(hint.textContent).toContain('общая сумма чека');
    expect(hint.textContent).toContain('человеко-дни (4)');
  });

  it('общая сумма чека: явно сказано, что дневной разбивки факта нет', () => {
    render(<PrintDocumentView vm={vmFixture({
      hasGrandTotal: true,
      anyFactKpi: true,
      anyFactDays: false,
      kpi: kpiFixture({ totalActual: 480, personDays: 4 }),
    })} />);

    const hint = screen.getByTestId('print-grand-total-hint');
    expect(hint.textContent).toContain('дневной разбивки факта нет');
    expect(hint.textContent).toContain('480');
  });

  it('точное значение дня печатается без «≈» и без формулы оценки', () => {
    render(<PrintDocumentView vm={vmFixture({
      days: [dayFixture({ perPersonDay: 50, perPersonDayApprox: false })],
    })} />);

    expect(screen.queryByText(/≈\s*50/)).toBeNull();
    expect(screen.queryByTestId('print-per-person-day-hint')).toBeNull();
  });
});

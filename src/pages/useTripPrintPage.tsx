/* eslint-disable no-restricted-syntax -- печатный документ: фиксированные цвета для PDF */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

// UX-осмотр 31.10 (п.1): форма слова «N приёмов» — единый источник (utils/text)
import { loadBought, loadActualQty, refreshBoughtFromServer, forgetTripBoughtSyncState, BOUGHT_SYNC_SOFT_TIMEOUT_MS, type ChecklistActual } from '../utils/tripStaging';
import { type TripManualItem } from '../api/tripManualItems';
import { manualForDay, manualForTrip } from '../utils/manualItems';
import { loadTripBundle, bundleToViewInput } from '../utils/tripLoader'; // cleanup-п.6: единый загрузчик
import { deriveTripView } from '../utils/tripDerived';
import { buildPrintModel, type PrintModel } from '../utils/printModel';
import type { MealType } from '../types';
import type { Trip } from '../types/tripDetail'; // cleanup-п.9

/**
 * Fix-4 (список 26.10, п.6): печатная версия похода — «красивый PDF» вместо
 * убогого чека. Маршрут /trips/:id/print (без Layout): документ открывается
 * в новой вкладке и сам предлагает диалог печати (в нём — «Сохранить как PDF»).
 *
 * Разделы (каждый — отдельная страница, .print-page):
 *  1. Меню по дням — СТРАНИЦА НА ДЕНЬ: приёмы, составы (с правками), позиции дня.
 *  2. Закупка — сводка по продуктам: категории, упаковки (чеклист), план/факт ₽.
 *  3. Деньги и выводы — итоги план/факт/Δ, на человека, на человеко-приём,
 *     разбивка по дням «кто сколько должен» (день / люди / сумма / на человека).
 *
 * Данные — cleanup-п.6: ЕДИНЫЙ загрузчик `utils/tripLoader` + общие view-модели
 * `deriveTripView` (как у страницы похода, этапа ④ и отчёта); документ — чистый
 * маппинг `utils/printModel`. Суммы печати больше не могут разойтись с приложением.
 */

// Fix-6 (п.3): цвета групп приёмов — те же оттенки, что у бейджей в приложении
const MEAL_PRINT_STYLE: Record<MealType, { bg: string; border: string; color: string }> = {
  BREAKFAST: { bg: '#FDF3D9', border: '#E7D3A0', color: '#8A6100' },
  LUNCH:     { bg: '#DDF2EE', border: '#A8DAD1', color: '#0F7A6E' },
  DINNER:    { bg: '#E4E9F7', border: '#B9C4E4', color: '#3B4E8C' },
  SNACK:     { bg: '#FBE7DD', border: '#EFC3AC', color: '#B14A17' },
};

const MEAL_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Завтрак', LUNCH: 'Обед', DINNER: 'Ужин', SNACK: 'Перекус',
};

// cleanup-п.9: вместо локального интерфейса — общий тип Trip (types/tripDetail)

const fmtDate = (iso: string, opts?: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('ru-RU', opts ?? { day: 'numeric', month: 'long' });

export function useTripPrintPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [trip, setTrip] = useState<Trip | null>(null);
  const [menu, setMenu] = useState<PrintModel['menu']>([]);
  const [shopping, setShopping] = useState<Array<{
    ingredientId: string; ingredientName: string; unit: string;
    totalAmount: number; plannedCost?: number; actualCost?: number; excluded: boolean; manual?: boolean;
    /** Fix-6 (п.5): чек по позиции ВВЕДЁН — план в отчёте больше не нужен */
    hasFact?: boolean;
  }>>([]);
  const [checklist, setChecklist] = useState<PrintModel['checklist']>([]);
  // k1721: строки дней несут и «на человека в день» с признаком оценки.
  const [days, setDays] = useState<PrintModel['days']>([]);
  const [kpi, setKpi] = useState({
    totalPlanned: 0, totalActual: 0, perPerson: 0, perPersonMeal: 0,
    personMeals: 0, realPeople: 1, approx: true, personDays: 0,
  });
  const [boughtCount, setBoughtCount] = useState(0);
  const [boughtKeys, setBoughtKeys] = useState<Set<string>>(new Set());
  const [actualQty, setActualQty] = useState<Record<string, ChecklistActual>>({});
  const [manualByDay, setManualByDay] = useState<Record<string, TripManualItem[]>>({});
  const [tripManual, setTripManual] = useState<TripManualItem[]>([]);
  // k1679: общая сумма чека — KPI-факт печатается, дневного факта нет.
  const [hasGrandTotal, setHasGrandTotal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const tripKey = String(id);
        // KB-15: отметки «взято» живут на сервере, в LS — только кэш. Гидрация
        // ДО чтения loadBought/построения view: иначе на новом устройстве
        // (пустой LS) документ печатался с «взято 0» и без ✓ в закупке.
        // Стартует параллельно загрузке бандла; сеть не блокирует печать —
        // по мягкому таймауту работаем на локальном кэше.
        const boughtReady = refreshBoughtFromServer(tripKey, { timeoutMs: BOUGHT_SYNC_SOFT_TIMEOUT_MS });
        // cleanup-п.6: один загрузчик на страницу похода, отчёт и печать;
        // view-модели — те же, что у этапа ②/④ (серверные оверрайды и
        // серверные исключения печать теперь тоже видит).
        const bundle = await loadTripBundle(tripKey, { withProducts: true });
        await boughtReady; // skipBoughtRefresh ниже — гидрация уже сделана здесь
        const v = deriveTripView(await bundleToViewInput(bundle, tripKey, { skipBoughtRefresh: true }));
        if (cancelled) return;
        // Отметки чеклиста/факт-количества — локальный кэш поверх серверного
        // набора (гидратирован выше, до построения view).
        const bought = loadBought(tripKey);
        const actualQtyData = loadActualQty(tripKey);

        // Модель документа — чистый маппинг view-моделей (utils/printModel)
        const model = buildPrintModel(bundle.trip, v);

        // ручные позиции для меню-страниц
        const byDay: Record<string, TripManualItem[]> = {};
        for (const d of bundle.trip.days ?? []) byDay[d.id] = manualForDay(bundle.manualItems, d.id);

        setTrip(bundle.trip);
        setMenu(model.menu);
        setShopping(model.shopping);
        setChecklist(model.checklist);
        setDays(model.days);
        setKpi(model.kpi);
        setHasGrandTotal(model.hasGrandTotal);
        setBoughtCount(bought.size);
        setBoughtKeys(bought);
        setActualQty(actualQtyData);
        setManualByDay(byDay);
        setTripManual(manualForTrip(bundle.manualItems));
      } catch (err) {
        console.error('Print view failed:', err);
        if (!cancelled) setError('Не удалось подготовить печатную версию');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      // KB-15: in-memory seq/очередь похода не должны течь по числу открытых
      // экранов (LS-кэш и dirty-флаг остаются — они переживают перезагрузку).
      if (id != null) forgetTripBoughtSyncState(String(id));
    };
  }, [id]);

  // Fix-5 (п.13): НЕ открываем диалог печати автоматически — только по кнопке.
  // «Не надо автоматом открывать мне печать, пока я не хочу печатать».

  const included = shopping.filter(r => !r.excluded);
  // Fix-6 (п.5): «если чек утверждён — план просто засоряет вывод».
  // allFact — все позиции с чеком: плановые колонки не показываем вовсе.
  const anyFact = included.some(r => r.hasFact);
  const allFact = included.length > 0 && included.every(r => r.hasFact);
  // k1679: с общей суммой чека построчного факта нет — дневные колонки «Факт»
  // не печатаем, но KPI-факт (общая сумма) показываем.
  const anyFactKpi = anyFact || hasGrandTotal;
  const anyFactDays = anyFact && !hasGrandTotal;
  const realPeopleLabel = Number.isInteger(kpi.realPeople) ? String(kpi.realPeople) : kpi.realPeople.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  // Fix-7 (п.27): ОДИНАКОВЫЕ ширины колонок во всех категорийных таблицах
  // закупки (Фрукты/Супы/… не «пляшут» друг относительно друга)
  const printCols = (
    <colgroup>
      <col />
      <col style={{ width: '15%' }} />
      <col style={{ width: '15%' }} />
      {!allFact && <col style={{ width: '16%' }} />}
      {(anyFact || allFact) && <col style={{ width: '17%' }} />}
    </colgroup>
  );

  return {
    loading, error, trip, menu, shopping, checklist, days, kpi, boughtCount, boughtKeys, actualQty, manualByDay, tripManual,
    id, navigate, included, anyFact, allFact, anyFactKpi, anyFactDays, hasGrandTotal, realPeopleLabel, printCols, fmtDate, MEAL_LABELS, MEAL_PRINT_STYLE,
  };
}

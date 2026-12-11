/**
 * Подзадача 26 аудита (2026-10-29): состояние и мутации страницы похода,
 * вынесенные из `TripDetailPage.tsx` (R8/R9) в хук. Страница осталась тонкой
 * обёрткой: layout + вкладки + модалки; производные данные считает чистый
 * модуль `utils/tripDerived.ts`, презентация — в компонентах Trip*.
 *
 * ЕДИНСТВЕННЫЙ владелец состояния (критерий «нет дублирования state»):
 * компоненты получают данные и колбэки только через props.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';

import { api } from '../api/client';
import { useToast } from '../components/ToastProvider';
import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7)
import { checklistRowKey, ingredientKeyOf } from '../utils/checklist';
import { sortMeals } from '../utils/mealOrder';
import { loadActualPrices, saveActualPrice, loadExcluded, setExcluded as persistExcluded, loadBought, setBought as persistBought, loadActualQty, setActualQty, onTripStageChange, refreshBoughtFromServer, forgetTripBoughtSyncState, refreshActualQtyFromServer, forgetTripActualQtySyncState, type ChecklistActual, type ActualPriceDraft } from '../utils/tripStaging'; // U32 + Fix-2(п.6) + Fix-5(п.21) + Fix-8(п.6)
import { unitFromTotal } from '../utils/checkInput';
import { toProductUnit } from '../utils/checkUnits'; // k1651: единицы ② → учётная единица
import type { CheckRow } from '../components/ChecksModel';
import { type TripIngredientEdit } from '../api/tripEdits'; // U30
import { getManualItems, deleteManualItem, type TripManualItem } from '../api/tripManualItems'; // U40
import { deletePriceOverride } from '../api/tripDetail'; // k1644 п.3: очистка чека — DELETE, не PUT null
import { deleteLocalMeal } from '../offline/tripLocalActions';
import { readCachedTripDetail } from '../offline/tripDetailCache';
import { nextDir, type SortDir } from '../utils/rowSort'; // U26–U28
import { getServerExclusions, parseExclusionKey } from '../api/shoppingExclusions'; // Fix-3 / R2
import { enqueueTripEdit, flushTripEdits } from '../offline/tripEditsOffline';
import {
  hydrateAmountOverrides, hydrateChecksGrand, saveAmountOverrideLocal, saveChecksGrandLocal,
} from '../offline/tripEditStaging';
import { deriveTripView } from '../utils/tripDerived';
import { loadTripBundle } from '../utils/tripLoader'; // cleanup-п.6: единый загрузчик
import { hydrateChecklist } from '../repositories/ChecklistStore'; // k201: «взято»/факт из Dexie
import { parseStage } from '../components/StageTabBar';
// Стадия этапа: per-trip ключ, приоритет URL, одноразовая миграция старого ключа.
import { dropLegacyStage, resolveStage, writeSavedStage } from '../utils/tripStage';
import { useAuth } from '../components/AuthProvider'; // cleanup-п.7: роль — из контекста
import type { AddMealDayContext } from '../components/AddMealModal';
import type { MealType } from '../types';
import type { ActualAmount } from '../utils/checkUnits';
import type { Trip, Recipe, Price, TabType, ShoppingSortField } from '../types/tripDetail';
import type { Ingredient } from '../types';

export function useTripDetail() {
  const { showError, showInfo } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm(); // Fix-6 (п.7)
  const { id } = useParams<{ id: string }>();
  // Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 2): этап живёт в
  // URL (?stage=) — ссылкой попадаем в нужный этап, e2e детерминированы.
  // Старые значения (dayShopping/person/checklist/overrides) маппятся в этапы.
  const [searchParams, setSearchParams] = useSearchParams();
  // подзадача 10 (30.10.2026): deep-link «В меню похода…» из каталога блюд —
  // ?addMeal=<dayId> открывает модалку приёма на выбранном дне этапа ①
  const addMealHandled = useRef(false);
  // Стадия этапа: URL `?stage=` приоритетнее сохранённой; сохранённая — per-trip
  // (`trip:<id>:lastStage`), иначе открытие другого похода показывало чужую
  // стадию (владелец 10.12.2026: «дошёл до чеков, вышел — всё скинулось»).
  // Старое общее значение применяется один раз и удаляется (utils/tripStage).
  //
  // Стадия хранится ВМЕСТЕ с походом, которому принадлежит: при смене `:id`
  // (переход между походами без размонтирования) стадия прежнего похода не
  // должна записаться в ключ нового (ревью 10.12.2026: `trip:1:lastStage='store'`
  // затирался на `checks` при переходе на поход 2 и обратно).
  const [stageState, setStageState] = useState<{ tripId?: string; stage: TabType }>(
    () => ({ tripId: id, stage: resolveStage(id, searchParams.get('stage')) }),
  );
  // Пока принадлежность не сошлась с текущим `:id`, стадию разрешаем заново
  // (URL → сохранённая этого похода → «Меню»): чужую стадию не отрисовываем
  // и не сохраняем. Эффект ниже переносит это в state.
  const activeTab: TabType = stageState.tripId === id
    ? stageState.stage
    : resolveStage(id, searchParams.get('stage'));
  const applyStage = (t: TabType) => {
    setStageState({ tripId: id, stage: t });
    writeSavedStage(id, t);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stage', t);
        return next;
      },
      { replace: true },
    );
  };
  // Переход между стадиями — ниже, после объявления `trip`: ему нужны флаги
  // подтверждения из данных похода.

  // Смена похода без размонтирования (внутри /trips/:id): разрешаем стадию для
  // нового `:id` (URL → его сохранённая стадия) и переносим в state. Объявлен
  // ДО эффекта записи: на этом рендере stageState ещё принадлежит прошлому
  // походу, и запись блокируется проверкой `stageState.tripId === id`.
  useEffect(() => {
    if (stageState.tripId === id) return;
    const resolved = resolveStage(id, searchParams.get('stage'));
    setStageState({ tripId: id, stage: resolved });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Миграция: общий ключ `trip:lastStage` применяется только при первом
  // открытии любого похода (его прочитал resolveStage выше) и удаляется —
  // иначе стадия продолжала бы «перетекать» между походами.
  useEffect(() => {
    dropLegacyStage();
  }, []);

  // URL всегда главнее и самодостаточен:
  // - `?stage=` пришёл извне (ссылка, «назад/вперёд» — popstate) → принимаем
  //   стадию из URL, а не откатываем адрес к своей;
  // - старый алиас (`?stage=checklist`) → канонизируем в этап;
  // - стадии в URL нет → дописываем `?stage=<текущая>` (replace, без записи в
  //   историю): адрес похода можно сохранить/переслать.
  useEffect(() => {
    const raw = searchParams.get('stage');
    if (raw) {
      const fromUrl = parseStage(raw);
      if (fromUrl !== activeTab) {
        setStageState({ tripId: id, stage: fromUrl });
        return; // канонизацию URL сделает следующий проход, когда state догонит
      }
      if (raw === fromUrl) return; // уже канонический адрес
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stage', activeTab);
        return next;
      },
      { replace: true },
    );
  }, [id, activeTab, searchParams, setSearchParams]);

  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const [dayPeopleOverride, setDayPeopleOverride] = useState('');
  const [trip, setTrip] = useState<Trip | null>(null);
  // k1647 / срез 2 (решение владельца 10.12.2026): «кнопки нам нахер не нужны,
  // мы делаем переход в следующую стадию и подтверждаем переход, а в вебе даже
  // не подтверждаем — это автоматом происходит».
  //
  // Переход ВПЕРЁД сам выставляет `menuApproved`/`shoppingApproved` (поля
  // остаются в данных — решение владельца), переход НАЗАД их не снимает.
  // Правка меню/закупки сбрасывает флаг на сервере (k1681), поэтому следующий
  // переход вперёд выставляет его снова.
  //
  // POST-эндпоинты — toggle: вызываем их ТОЛЬКО когда флаг снят, иначе «лишний»
  // approve снял бы подтверждение. Диалогов подтверждения нет — переход и есть
  // подтверждение.
  const STAGE_ORDER: Record<TabType, number> = { menu: 0, shopping: 1, store: 2, checks: 3, ready: 4 };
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
  const confirmTransition = (target: TabType) => {
    if (!tripRef.current || STAGE_ORDER[target] <= STAGE_ORDER[activeTab]) return;
    const needsMenu = STAGE_ORDER[target] >= STAGE_ORDER.shopping;
    const needsShopping = STAGE_ORDER[target] >= STAGE_ORDER.store;
    approvals.current = approvals.current
      .then(async () => {
        if (needsMenu) await postApproval('menu');
        if (needsShopping) await postApproval('shopping');
      })
      .catch(() => undefined);
  };

  /**
   * Переключение стадии: сама стадия меняется сразу (сеть не задерживает
   * переход), подтверждение ставится в фоне.
   */
  const setActiveTab = (t: TabType) => {
    applyStage(t);
    confirmTransition(t);
  };
  // Стадия похода запоминается per-trip, но только когда она РАЗРЕШЕНА для
  // текущего `:id` и поход реально загружен: иначе ключ нового похода получал
  // стадию предыдущего, а несуществующий поход создавал мусорный ключ.
  useEffect(() => {
    if (!id || stageState.tripId !== id) return;
    if (!trip || String(trip.id) !== String(id)) return;
    writeSavedStage(id, activeTab);
  }, [id, trip, activeTab, stageState.tripId]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  // navigation-п.5: read-only просмотр блюда из меню (sheet на данных снепшота)
  const [viewRecipeId, setViewRecipeId] = useState<string | null>(null);
  // V20: копии блюд похода (snowshot) — нужны для рендера меню и расчётов
  const [tripRecipes, setTripRecipes] = useState<Recipe[]>([]);
  // V20: меню ищет блюдо и по глобальному id (пикер), и по id копии (приёмы пищи)
  const recipesMap = useMemo(
    () => new Map([...recipes, ...tripRecipes].map((r: Recipe) => [r.id, r])),
    [recipes, tripRecipes]
  );

  const [prices, setPrices] = useState<Price[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // k201: идёт ФОНОВАЯ перечитка (после мутации). Новая загрузка похода (:id
  // сменился) не должна считаться завершённой по `finally` старой — иначе
  // экран на миг показывал «Поход не найден» до ответа своего GET.
  const [reloading, setReloading] = useState(false);

  // ===== FORM-meal-composition-spec §2: Модалка A (добавление приёма) + Модалка B (состав) =====
  // cleanup-п.7: роль редактора — из AuthContext (без своего /auth/me)
  const { isAdmin: isEditorAdmin } = useAuth();
  /** A: { dayId, dayIndex, mealType } — контекст карточки дня (§2.1) */
  const [addMealCtx, setAddMealCtx] = useState<(AddMealDayContext & { mealType?: MealType; recipeId?: string }) | null>(null);
  /** B: существующий приём (id + день) — состав редактируется только для него (§2.2) */
  const [compositionMeal, setCompositionMeal] = useState<{ dayId: string; mealId: string } | null>(null);

  // ===== Фаза 13 (п.6/7): общий стейдж фактических цен и исключений =====
  // Поднят на уровень страницы: виды этапа ② («На поход», «По дням»; «На человека»
  // этап ④ «Чеки и итог» читают ОДИН источник — цифры синхронны между этапами,
  // а черновики не теряются при размонтировании вкладок.
  // Сохранение между сессиями — per-trip localStorage (по требованию задачи).
  // U32 (список 26.10): ЕДИНЫЙ стейдж tripStaging + подписка на его события.
  // Раньше страница читала localStorage один раз при монтировании и не слышала
  // изменения из этапа ④ «Чеки и итог» — ввод чека не перерисовывал
  // «Закупку/По дням/На человека». Теперь saveActualPrice/setExcluded рассылают
  // событие, sync() ниже обновляет оба набора — зависимые экраны перерисовываются.
  const tripKey = String(id ?? '');
  const [draftOverrides, setDraftOverrides] = useState<Record<string, ActualPriceDraft>>({});
  // cleanup-п.5: серверные оверрайды факт-цен (GET /trips/:id/price-overrides) —
  // фолбэк-источник чека, введённого в другой сессии. Загружает СТРАНИЦА (единый
  // пайплайн), этап ④ своих запросов больше не делает.
  const [serverOverrides, setServerOverrides] = useState<Record<string, ActualPriceDraft>>({});
  /** k706: серверная оценка итога (если часть цен не введена). */
  const [shoppingEstimate, setShoppingEstimate] = useState<{ estimated: boolean; estimatedTotal: number } | undefined>();
  /** k1680: средняя цена продукта по позициям summary (третий приоритет оценки). */
  const [avgUnitPrices, setAvgUnitPrices] = useState<Record<string, number> | undefined>();
  /** k1681: правки количества (сервер + ещё не досланные локальные). */
  const [amountOverrides, setAmountOverrides] = useState<Record<string, number>>({});
  /** k1679/offline: локальная (ещё не подтверждённая) общая сумма чека. */
  const [grandLocal, setGrandLocal] = useState<{ pending: boolean; value: number | null }>({ pending: false, value: null });
  const [shoppingExcluded, setShoppingExcluded] = useState<Set<string>>(new Set());
  const [checklistBought, setChecklistBought] = useState<Set<string>>(new Set());
  // Владелец 07.11.2026: очищенная цена должна исчезнуть и с серверной части —
  // иначе старый серверный оверрайд возвращался и строка оставалась зачёркнутой.
  const [clearedPrices, setClearedPrices] = useState<Set<string>>(new Set());
  // Fix-6 (п.8): сколько РЕАЛЬНО берём — {amount, unit} свободно (г/кг/мл/л/шт/уп),
  // общий стейдж с чеком («Взяли» в чеке берётся ОТСЮДА, повторного ввода нет)
  const [actualQty, setActualQtyState] = useState<Record<string, ChecklistActual>>({});

  useEffect(() => {
    const sync = () => {
      setDraftOverrides(loadActualPrices(tripKey));
      setShoppingExcluded(loadExcluded(tripKey));
      setChecklistBought(loadBought(tripKey));
      setActualQtyState(loadActualQty(tripKey));
    };
    sync();
    return onTripStageChange(tripKey, sync);
  }, [tripKey]);

  // Fix-3 / PLAN R2: серверные исключения — источник истины для глобальных ключей.
  // При загрузке мержим серверный набор в локальный стейдж (union), переключения
  // синхронизируем идемпотентным PUT. По-дневные ключи ('дата::id') остаются
  // клиентскими до расширения серверного контракта (PLAN, R2 шаг 2).
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      const server = await getServerExclusions(String(id));
      if (cancelled || server.length === 0) return;
      const merged = new Set(loadExcluded(String(id)));
      let changed = false;
      for (const k of server) if (!merged.has(k)) { merged.add(k); changed = true; }
      if (changed) persistExcluded(String(id), merged);
    })();
    return () => { cancelled = true; };
  }, [id]);

  // KB-15: отметки «взято» чеклиста — сервер источник истины, localStorage остаётся
  // кэшем/буфером офлайн-записи. Сервер недоступен (null) → локальный набор не трогаем.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      // BL-27: «взято» и фактическое количество — два независимых серверных набора,
      // оба гидратируются при открытии похода (последовательно: общая очередь сети).
      await refreshBoughtFromServer(String(id));
      const qty = await refreshActualQtyFromServer(String(id));
      if (!cancelled) {
        setChecklistBought(loadBought(String(id)));
        setActualQtyState(qty);
      }
    })();
    return () => {
      cancelled = true;
      // KB-15 / BL-27: снимаем in-memory состояние синхронизации похода при
      // размонтировании (LS-кэш и dirty-флаги остаются — офлайн-правки должны
      // пережить перезагрузку).
      forgetTripBoughtSyncState(String(id));
      forgetTripActualQtySyncState(String(id));
    };
  }, [id]);

  // ===== Патч «UX-список 26.10»: серверные правки состава (U30), ручные позиции (U40),
  // справочник продуктов для фасовки/категорий (U38/U40), сортировка закупки (U26),
  // чекбокс-чеклист «куплено» в рамках сессии (U38). =====
  const [tripEdits, setTripEdits] = useState<TripIngredientEdit[]>([]);
  const [manualItems, setManualItems] = useState<TripManualItem[]>([]);
  // Задача «убрать any»: продукты — это Ingredient, а не Record<string, unknown>.
  const [products, setProducts] = useState<Ingredient[]>([]);
  const [sortSpec, setSortSpec] = useState<{ field: ShoppingSortField; dir: SortDir }>({ field: 'ingredientName', dir: 'asc' });
  const [manualCtx, setManualCtx] = useState<{ dayId: string | null; dayLabel?: string } | null>(null);

  useEffect(() => {
    // k201: «взято» и факт количества — владелец Dexie, чтение СИНХРОННОЕ из
    // кэша памяти (ChecklistStore). Без гидратации после перезагрузки кэш пуст:
    // магазин/чеки считают по пустому набору и тут же перезаписывают его
    // (PUT полной заменой). Гидратируем ДО загрузки бандла.
    if (!id) return;
    let cancelled = false;
    void hydrateChecklist(String(id))
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) void loadData();
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /**
   * transparency-п.5: `background=true` — перечитка после мутаций БЕЗ снятия
   * контента (никакого full-page мигания): loading не взводим, контент этапа
   * остаётся на месте, данные обновляются по ответу.
   */
  const loadData = async (background = false) => {
    // k201: ответ старой загрузки (другой поход/устаревшая перечитка) не должен
    // ни гасить спиннер нового экрана, ни выставлять ему ошибку.
    const requestedId = String(id ?? '');
    const stillCurrent = () => String(id ?? '') === requestedId;
    if (background) setReloading(true);
    try {
      if (!background) setLoading(true);
      setError(null);
      // cleanup-п.6: ЕДИНЫЙ загрузчик данных похода (utils/tripLoader) —
      // те же запросы, что и у отчёта/печати; один пайплайн на три потребителя.
      const b = await loadTripBundle(String(id), { withProducts: true });
      // k332: бандл поднят из локального кэша (сервер не ответил) — данные есть,
      // ошибку/тост не показываем: страница читаемая, только данные прошлой сессии.
      if (b.fromCache) console.warn('[trip] данные похода из локального кэша (нет сети)');
      if (!stillCurrent()) return;
      // P2: кэш (k332) может содержать СТАРОЕ подтверждение, а правка его уже
      // сняла. Флаги из кэша не перебивают локальные, и состояние остаётся
      // stale — следующий переход вперёд всё равно отправит POST.
      if (b.fromCache) {
        setTrip((prev) => (prev
          ? { ...b.trip, menuApproved: prev.menuApproved, shoppingApproved: prev.shoppingApproved }
          : b.trip));
      } else {
        setTrip(b.trip);
        // Сервер отдал актуальный поход — расхождение флагов снято.
        approvalsStale.current = false;
      }
      setRecipes(b.recipes);
      setTripRecipes(b.tripRecipes);
      setPrices(b.prices);
      setTripEdits(b.tripEdits);
      setManualItems(b.manualItems);
      setProducts(b.products);
      setServerOverrides(b.serverOverrides);
      setShoppingEstimate(b.shoppingEstimate);
      setAvgUnitPrices(b.avgUnitPrices);
      // k1681/offline-trip-edits: правки количества и общая сумма чека — с
      // учётом ещё не досланных локальных изменений (очередь).
      const amounts = await hydrateAmountOverrides(String(id), b.amountOverrides ?? {});
      const grand = await hydrateChecksGrand(String(id), b.trip.checksGrandTotal ?? null);
      if (!stillCurrent()) return;
      setAmountOverrides(amounts.values);
      setGrandLocal(grand);
    } catch (err) {
      if (!stillCurrent()) return;
      // Перечитка не удалась — состояние флагов больше не гарантировано:
      // следующий переход вперёд обязан перепроверить/выставить подтверждение.
      approvalsStale.current = true;
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      console.error('Failed to load trip:', err);
      // ЗАДАЧА 3: тост; устаревшие данные не сбрасываем намеренно —
      // показываем ошибку поверх, страница похода остаётся читаемой.
      // KB-34 (UX-осмотр 31.10, п.11): чужой поход неотличим от несуществующего —
      // 404 (mock-паритет с TripService). Текст для 404 свой и на RU: detail из
      // ProblemDetail английский («Trip 77 not found»), показывать его нельзя.
      // status живёт в корне (mock бросает плоский объект) и в err.error (real:
      // ApiClientError оборачивает ProblemDetail) — учитываем оба.
      const status = Number(e?.status ?? e?.error?.status);
      const notFound = status === 404;
      const message = notFound ? 'Поход не найден или недоступен' : 'Не удалось загрузить данные';
      // Фоновая перечитка (после правки) не должна гасить уже показанный экран:
      // данные на экране остаются, пользователь видит только тост. Иначе при
      // упавшем GET (P2) пропадали кнопки стадий и переход был невозможен.
      if (!background) setError(message);
      showError(notFound ? message : (e?.detail || 'Не удалось загрузить данные похода'));
    } finally {
      if (stillCurrent()) {
        setLoading(false);
        setReloading(false);
      }
    }
  };

  const toggleDay = (dayId: string) => {
    const next = new Set(expandedDays);
    if (next.has(dayId)) next.delete(dayId);
    else next.add(dayId);
    setExpandedDays(next);
  };

  // ===== FORM-meal-composition-spec §2: обработчики Модалок A/B =====

  /** A закрыта; если шорткат «добавить и настроить состав» — открываем B для созданного приёма. */
  const handleMealAdded = (meal: { id: string }, opts: { openComposition: boolean }) => {
    if (!addMealCtx) return;
    const dayId = addMealCtx.dayId;
    setAddMealCtx(null);
    // k941: локальный приём вставляем в state сразу, серверную перечитку не ждём.
    if (meal.id.startsWith('local-meal-')) {
      const local = meal as unknown as import('../types').TripMeal;
      setTrip((prev) => prev ? { ...prev, days: prev.days?.map((d) => String(d.id) === String(dayId)
        ? { ...d, meals: sortMeals([...(d.meals ?? []), local]) } : d) } : prev);
      return;
    }
    void (async () => {
      // transparency-п.5: после мутации — фоновая перечитка (контент не гаснет)
      // k1681: добавленный приём снимает подтверждение на сервере — локально тоже.
      invalidateApprovals();
      await loadData(true);
      if (opts.openComposition) setCompositionMeal({ dayId, mealId: meal.id });
    })();
  };

  const handleDeleteMeal = async (dayId: string, mealId: string, mealName: string, dayDate: string) => {
    if (!trip) return;
    // Fix-6 (п.7): приём пищи — ядро плана; удаление пересчитывает всё
    const ok = await confirm({
      title: 'Убрать позицию?',
      confirmLabel: 'Убрать блюдо',
      cancelLabel: 'Оставить',
      tone: 'danger',
      message: (
        <>
          <b>{mealName}</b> будет убрано из списка приёмов. Само блюдо останется в справочнике — вернуть можно через «Добавить блюдо».
        </>
      ),
    });
    if (!ok) return;
    try {
      await api.del(`/trips/${trip.id}/days/${dayId}/meals/${mealId}`);
      invalidateApprovals(); // k1681: удаление приёма снимает подтверждение
      await loadData(true); // transparency-п.5: фоновая перечитка
    } catch (err) {
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      // k941: офлайн-удаление — сразу из локального state и в очередь, без перечитки.
      if ((e?.status ?? e?.error?.status) == null) {
        await deleteLocalMeal(trip.id, dayId, mealId);
        setTrip((prev) => prev ? { ...prev, days: prev.days?.map((d) => String(d.id) === String(dayId)
          ? { ...d, meals: (d.meals ?? []).filter((m) => String(m.id) !== String(mealId)) } : d) } : prev);
        showInfo('Нет сети: приём удалён локально и уйдёт при синхронизации');
        return;
      }
      console.error('Failed to delete meal:', err);
      showError(e?.detail || 'Не удалось удалить приём пищи');
    }
  };

  const handleUpdateDayPeople = async (dayId: string) => {
    if (!trip) return;
    // offline-trip-edits: смена состава дня пока идёт только на сервер — офлайн
    // честно говорим, что нужна сеть (локальной очереди для неё нет).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showInfo('Нет сети: изменить число участников дня можно после подключения');
      return;
    }
    const val = dayPeopleOverride ? parseInt(dayPeopleOverride) : null;
    try {
      await api.put(`/trips/${trip.id}/days/${dayId}`, {
        peopleOverride: val ?? undefined
      });
      setEditingDay(null);
      setDayPeopleOverride('');
      invalidateApprovals(); // k1681/B2: пересчёт порций дня снимает подтверждение
      await loadData(true); // transparency-п.5: фоновая перечитка
    } catch (err) {
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      console.error('Failed to update day:', err);
      // ЗАДАЧА 3: действие пользователя должно давать видимый отклик
      showError(e?.detail || 'Не удалось обновить количество людей на день');
    }
  };

  /** Фаза 13 (п.5) + Fix-2 (п.5): переключатель soft-disable.
   * С dayDate — исключение ТОЛЬКО этого дня (количество дня уходит из закупки,
   * в остальные дни позиция продолжает закупаться); без — глобальное. */
  const toggleShoppingExcluded = (key: string) => {
    const next = new Set(shoppingExcluded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    // U32: пишем в общий стейдж — событие обновит и эту страницу, и этап ④ «Чеки и итог»
    persistExcluded(tripKey, next);
    setShoppingExcluded(next);
    // offline-trip-edits: исключение локально применено, дальше — очередь
    // (PUT всего набора идемпотентен). Не ушло — останется и уйдёт при связи.
    void (async () => {
      await enqueueTripEdit('shopping', tripKey, 'update', {
        items: [...next].map(parseExclusionKey),
      });
      if (await flushTripEdits()) {
        invalidateApprovals(); // k1681: исключение меняет закупку
        await loadData(true);
      }
    })();
  };

  /**
   * k1681: «правка количества» в ② — оверрайд «нужно». Локально применяется
   * сразу (через view), затем уходит PUT/DELETE; офлайн — очередь.
   * `null` = «Сбросить к расчёту» (DELETE строки оверрайда).
   */
  const commitAmountOverride = (ingredientId: string, value: { amount: number; unit: string } | null) => {
    const key = String(ingredientId);
    let amount: number | null = null;
    if (value != null && Number.isFinite(value.amount) && value.amount >= 0) {
      // k1651 (P1): в ② единицу можно переключить (кг↔г), но сервер и view
      // работают в УЧЁТНОЙ единице продукта. «200 г» → 0,2 кг: иначе в закупку
      // уходило 200 кг и «Итог» раздувался до сотен тысяч рублей.
      const productUnit = view?.shoppingAll.find(i => String(i.ingredientId) === key)?.unit
        ?? view?.includedShoppingFinal.find(i => String(i.ingredientId) === key)?.unit;
      const converted = productUnit ? toProductUnit(value.amount, value.unit, productUnit) : value.amount;
      if (converted == null) {
        showError(`Не удалось пересчитать количество: «${value.unit}» несовместимы с учётной единицей продукта`);
        return;
      }
      amount = converted;
    }
    saveAmountOverrideLocal(tripKey, key, amount);
    setAmountOverrides((prev) => {
      const next = { ...prev };
      if (amount == null) delete next[key];
      else next[key] = amount;
      return next;
    });
    void (async () => {
      await enqueueTripEdit(
        'amountOverride',
        `${tripKey}/${key}`,
        amount == null ? 'delete' : 'update',
        amount == null ? {} : { amount },
      );
      if (await flushTripEdits()) {
        invalidateApprovals(); // k1681: правка количества меняет закупку
        await loadData(true);
      }
    })();
  };

  /** U40: перечитать ручные позиции после добавления/удаления. */
  const refreshManual = async () => {
    try {
      setManualItems(await getManualItems(String(id)));
      invalidateApprovals(); // k1681: ручная позиция входит в закупку
    } catch {
      // k941: офлайн — показываем локально применённые позиции из кэша.
      const cached = readCachedTripDetail(String(id));
      if (cached) setManualItems(cached.bundle.manualItems ?? []);
    }
  };

  const handleDeleteManual = async (itemId: string, itemName: string) => {
    // Fix-6 (п.7): удаление позиции меняет закупку/чек — предупреждаем
    const ok = await confirm({
      title: `Удалить позицию «${itemName}»?`,
      confirmLabel: 'Удалить',
      message: <>Позиция уйдёт из закупки и чека, суммы пересчитаются. Отменить удаление будет нельзя.</>,
    });
    if (!ok) return;
    try {
      await deleteManualItem(String(id), itemId);
      await refreshManual();
    } catch (err) {
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      showError(e?.detail || 'Не удалось удалить позицию');
    }
  };

  /**
   * k1679 (10.12.2026): «общая сумма чека» — сохранённый факт похода, а не
   * локальный стейт экрана. Главнее построчных чеков: после сохранения
   * `view.moneyTotals` и `readiness.checks` считаются от неё. `null` = снять
   * (DELETE /checks-grand) — расчёт снова по позициям.
   */
  const commitChecksGrand = async (amount: number | null) => {
    if (!id) return;
    const value = amount != null && Number.isFinite(amount) && amount > 0 ? amount : null;
    // offline-trip-edits: локально применяем сразу (view читает этот стейт),
    // затем PUT/DELETE; офлайн — очередь, при reload значение не потеряется.
    saveChecksGrandLocal(tripKey, value);
    setGrandLocal({ pending: true, value });
    await enqueueTripEdit(
      'checksGrand',
      tripKey,
      value == null ? 'delete' : 'update',
      value == null ? {} : { amount: value },
    );
    if (await flushTripEdits()) {
      // Успех: очередь пуста, сервер — источник истины (гидрация снимет pending).
      await loadData(true);
    }
  };

  /**
   * cleanup-п.5: фиксация факт-цены этапа ④ — сумма чека за позицию → цена за
   * единицу (Fix-3 п.5). Мутация живёт на странице: локальный стейдж (событие
   * перерисует ② без дублей) + серверный PUT price-overrides (best effort).
   * Fix-8 (п.6): факт не сбрасывается при изменении потребности — neededAt не пишем.
   *
   * k1714: возвращает false, когда сервер отклонил чек (409) и локальная запись
   * откачена, — экран «Чеки» по этому сигналу сбрасывает поле и итог. true
   * (или undefined у старых вызовов) = значение осталось: сохранено, в очереди
   * офлайн или сохранять нечего.
   */
  const commitCheckTotal = async (row: CheckRow, total: number | null): Promise<boolean> => {
    if (total == null || Number.isNaN(total)) {
      saveActualPrice(tripKey, row.ingredientId, null);
      setDraftOverrides(loadActualPrices(tripKey));
      setClearedPrices((prev) => {
        const next = new Set(prev);
        next.add(String(row.ingredientId));
        return next;
      });
    } else {
      setClearedPrices((prev) => {
        if (!prev.has(String(row.ingredientId))) return prev;
        const next = new Set(prev);
        next.delete(String(row.ingredientId));
        return next;
      });
      const unit = unitFromTotal(total, row.totalAmount);
      if (unit == null) return true; // нулевое количество — вводить некуда
      saveActualPrice(tripKey, row.ingredientId, { price: unit, total });
      // Пересобираем вью: без этого подтверждённая цена не меняла ни поле, ни итог.
      setDraftOverrides(loadActualPrices(tripKey));
    }
    // Владелец 07.11.2026: цена в «Чеках» = товар куплен -> отметка «Взято» в
    // чеклисте магазина. Пустая цена = «как будто её никогда не было»: снимаем
    // отметку, и строка возвращается к исходному виду («+ стоимость, ₽»).
    const boughtKey = checklistRowKey({ ingredientId: String(row.ingredientId), needed: row.totalAmount });
    const hasTotal = total != null && !Number.isNaN(total) && total > 0;
    const wantsBought = hasTotal;
    const boughtWasAdded = wantsBought && !checklistBought.has(boughtKey);
    if (checklistBought.has(boughtKey) !== wantsBought) {
      const next = new Set(checklistBought);
      if (wantsBought) next.add(boughtKey); else next.delete(boughtKey);
      persistBought(tripKey, next);
      setChecklistBought(next);
    }
    setDraftOverrides(loadActualPrices(tripKey));
    const unit = total == null || Number.isNaN(total) ? null : unitFromTotal(total, row.totalAmount);
    // offline-trip-edits: чек — тоже очередь. Онлайн отправляем сразу (нужен
    // статус 409 для отката), офлайн/сетевой сбой — в общую очередь.
    const queuePrice = () => enqueueTripEdit(
      'priceOverride',
      `${tripKey}/${row.ingredientId}`,
      unit == null ? 'delete' : 'update',
      unit == null ? {} : { actualPrice: unit, comment: 'чек' },
    );
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await queuePrice();
      return true;
    }
    try {
      if (unit == null) {
        // k1644 (ревью п.3): пустой чек (и позиция без количества) снимаются
        // УДАЛЕНИЕМ оверрайда. PUT с `actualPrice:null` бэкенд отклоняет
        // (409/400), строка остаётся и после reload чек возвращался. DELETE 204.
        await deletePriceOverride(tripKey, row.ingredientId);
        return true;
      }
      await api.put(`/trips/${tripKey}/price-overrides/${row.ingredientId}`, {
        actualPrice: unit,
        comment: 'чек',
      });
      return true;
    } catch (err) {
      // P0 10.12.2026: сервер может отклонить чек — позиция исключена из закупки
      // (409 EXCLUDED_FROM_SHOPPING), и он всё равно не считался бы. Показываем
      // причину и откатываем локальную запись: иначе поле врало бы о сохранении
      // (а «куплено» висело бы без чека).
      const e = err as { status?: number; error?: { status?: number; detail?: string }; detail?: string };
      const status = Number(e?.status ?? e?.error?.status);
      if (status === 409) {
        saveActualPrice(tripKey, row.ingredientId, null);
        setDraftOverrides(loadActualPrices(tripKey));
        setClearedPrices((prev) => {
          const next = new Set(prev);
          next.add(String(row.ingredientId));
          return next;
        });
        if (boughtWasAdded) {
          const next = new Set(checklistBought);
          next.delete(boughtKey);
          persistBought(tripKey, next);
          setChecklistBought(next);
        }
        showError(e?.error?.detail || e?.detail || 'Чек не сохранён: позиция исключена из закупки');
        return false;
      }
      /* сеть/нет роута — локальный стейдж сохранён, правка уходит в очередь и
         отправится при связи (а не потеряется, как раньше) */
      await queuePrice();
      return true;
    }
  };

  /**
   * Владелец 07.11.2026: сняли отметку «взято» в Магазине — цена в «Чеках»
   * тоже должна слететь (товар не куплен, значит и чека нет).
   */
  const clearCheckPrice = (ingredientId: string) => {
    saveActualPrice(tripKey, ingredientId, null);
    setClearedPrices((prev) => {
      const next = new Set(prev);
      next.add(ingredientId);
      return next;
    });
    setDraftOverrides(loadActualPrices(tripKey));
    // k1644 (ревью п.3): снятие цены = удаление оверрайда (DELETE 204), а не
    // PUT {actualPrice:null} — иначе бэкенд отвечал 409/400 и чек возвращался
    // после reload. offline-trip-edits: офлайн — очередь, не теряем правку.
    void (async () => {
      await enqueueTripEdit('priceOverride', `${tripKey}/${ingredientId}`, 'delete', {});
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        if (await flushTripEdits()) await loadData(true);
      }
    })();
  };
  const toggleBought = (key: string) => {
    const next = new Set(checklistBought);
    const wasBought = next.has(key);
    if (wasBought) next.delete(key); else next.add(key);
    persistBought(tripKey, next);
    setChecklistBought(next);
    // отметку сняли -> цена в «Чеках» слетает (ключ = ingredientId@нужно)
    if (wasBought) clearCheckPrice(ingredientKeyOf(key));
  };

  // Fix-8 (п.6): факт «Взяли» НЕ штампуется потребностью — изменение числа
  // людей/состава не стирает введённые значения закупки (цена за единицу и
  // фактическое количество продолжают действовать для нового «нужно»).
  const commitActualQty = (ingredientId: string, value: ActualAmount | null, _needed?: number) => {
    setActualQty(tripKey, ingredientId, value);
    setActualQtyState(loadActualQty(tripKey));
  };

  /** U26: клик по заголовку таблицы — то же поле меняет направление, другое — asc. */
  const handleSortField = (field: ShoppingSortField) => {
    setSortSpec(prev => prev.field === field
      ? { field, dir: nextDir(prev.dir) }
      : { field, dir: 'asc' });
  };

  // cleanup-п.5: факт-цены = локальный стейдж поверх серверных оверрайдов —
  // ЕДИНЫЙ источник для всех этапов (②, ④, отчёт): цифры не могут разъехаться.
  const effectiveOverrides = useMemo(() => {
    const merged: Record<string, ActualPriceDraft> = { ...serverOverrides, ...draftOverrides };
    // локально очищенные цены перебивают серверные (запись удалена пользователем)
    clearedPrices.forEach((id) => { delete merged[id]; });
    return merged;
  }, [serverOverrides, draftOverrides, clearedPrices]);

  // Производные view-модели — чистый модуль (тот же порядок вычислений, что
  // раньше был в теле страницы). До загрузки похода считать нечего.
  const view = trip
    ? deriveTripView({
        trip, recipes, tripRecipes, recipesMap, tripEdits, prices, manualItems,
        products, draftOverrides: effectiveOverrides, shoppingExcluded, checklistBought, sortSpec,
        shoppingEstimate,
        avgUnitPrices,
        amountOverrides,
        checksGrandTotal: grandLocal.pending ? grandLocal.value : undefined,
      })
    : null;

  /**
   * k1681 (решение владельца): отметки «куплено» НЕ теряются при изменении
   * меню/дней/количества — пересчитывается только нехватка. Ключ отметки
   * содержит «нужно» (id@штамп), поэтому при смене количества тот же продукт
   * получает новый ключ: переносим отметку по ingredientId. Сервер хранит пару
   * (id, штамп) — после переноса досылаем актуальный набор.
   */
  useEffect(() => {
    if (!view) return;
    const currentKeyById = new Map<string, string>();
    for (const key of view.checklistRowIds) {
      const id = ingredientKeyOf(key);
      if (id && !currentKeyById.has(id)) currentKeyById.set(id, key);
    }
    const next = new Set<string>();
    let changed = false;
    for (const key of checklistBought) {
      const id = ingredientKeyOf(key);
      const current = currentKeyById.get(id);
      if (current == null) {
        next.add(key); // позиции больше нет в закупке — отметку не трогаем
        continue;
      }
      next.add(current);
      if (current !== key) changed = true;
    }
    if (changed) {
      persistBought(tripKey, next);
      setChecklistBought(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- набор ключей, не массив
  }, [view?.checklistRowIds.join('|')]);

  const setAllBought = (on: boolean, allKeys: string[]) => {
    // k201: «взять всё» — КУПЛЕНО только то, что есть в этом походе. Раньше набор
    // собирался из всех переданных ключей, включая устаревшие (позиция со старым
    // «нужно»): на сервер уезжали отметки по неактуальным количествам.
    const all = new Set(view?.checklistRowIds ?? []);
    const next = on ? new Set(allKeys.filter((k) => all.has(k))) : new Set<string>();
    persistBought(tripKey, next);
    setChecklistBought(next);
    // «Снять всё» — снимаем и цены чеков затронутых позиций
    if (!on) allKeys.forEach((k) => clearCheckPrice(ingredientKeyOf(k)));
  };

  useEffect(() => {
    if (!trip || addMealHandled.current) return;
    const dayId = searchParams.get('addMeal');
    if (!dayId) return;
    addMealHandled.current = true;
    // navigation-п.1: «В меню похода…» переносит выбранное блюдо (?recipe=<id>)
    const recipeId = searchParams.get('recipe') ?? undefined;
    const idx = (trip.days ?? []).findIndex((d) => String(d.id) === dayId);
    if (idx >= 0) {
      const d = trip.days![idx];
      setAddMealCtx({ dayId: String(d.id), dayDate: d.dayDate, dayIndex: idx, recipeId });
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('addMeal');
      next.delete('recipe'); // оба параметра одноразовые — URL остаётся shareable
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);

  /**
   * BL-41 (AU-13): повторная загрузка после 409 CONCURRENT_MODIFICATION.
   * Данные похода + серверный набор «взято» (он живёт вне trip-бандла, поэтому
   * одного loadData недостаточно). Вызывается кнопкой «Обновить» в ConflictDialog.
   */
  const reloadAfterConflict = async () => {
    await loadData(true);
    if (!id) return;
    // BL-27: серверные наборы «взято» и факт количества живут вне trip-бандла —
    // после 409 их тоже надо перечитать, иначе диалог закроется со старыми данными.
    await refreshBoughtFromServer(String(id));
    const qty = await refreshActualQtyFromServer(String(id));
    setChecklistBought(loadBought(String(id)));
    setActualQtyState(qty);
  };

  // k943: «Принять серверное» в бейдже снимает локальную правку и просит
  // перечитать серверное состояние (включая вне-бандловые наборы).
  const reloadAfterConflictRef = useRef(reloadAfterConflict);
  reloadAfterConflictRef.current = reloadAfterConflict;
  useEffect(() => {
    const onRollback = () => { void reloadAfterConflictRef.current(); };
    window.addEventListener('trip:rollback', onRollback);
    return () => window.removeEventListener('trip:rollback', onRollback);
  }, []);

  return {
    id, trip, loading, error,
    activeTab, setActiveTab,
    expandedDays, editingDay, setEditingDay, dayPeopleOverride, setDayPeopleOverride,
    addMealCtx, setAddMealCtx, compositionMeal, setCompositionMeal,
    manualCtx, setManualCtx, isEditorAdmin,
    tripRecipes, manualItems, products, sortSpec,
    recipes, recipesMap, viewRecipeId, setViewRecipeId,
    checklistBought, actualQty, draftOverrides, shoppingExcluded,
    // k201: активные ключи строк чеклиста (для «взять всё» и свежести экрана)
    checklistRowIds: view?.checklistRowIds ?? [], reloading,
    view, confirmDialog,
    loadData, reloadInBackground: () => loadData(true),
    /**
     * P2 (ревью k1647): состав/меню сохранены — подтверждение на сервере снято
     * (k1681). Локальные флаги сбрасываем ДО перечитки: если GET упадёт, следующий
     * переход вперёд всё равно отправит POST и не оставит «Чеки» запертыми.
     */
    reloadAfterMenuEdit: () => { invalidateApprovals(); void loadData(true); },
    commitCheckTotal, commitChecksGrand,
    toggleDay, handleMealAdded, handleDeleteMeal, handleUpdateDayPeople,
    handleSortField, toggleShoppingExcluded, refreshManual, handleDeleteManual,
    toggleBought, commitActualQty, setAllBought,
    commitAmountOverride,
    reloadAfterConflict,
  };
}

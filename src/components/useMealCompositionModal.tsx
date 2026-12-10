import { useCallback, useEffect, useMemo, useState } from 'react';

import type { ProblemDetail } from '../types/errors';
import {
  api, getMealComposition, getTripRecipes, putMealComposition, humanize,
} from '../api/client';
import { categoryName } from '../utils/format'; // Release-1.0: единый формат чисел
import type { CompositionItem, CompositionPutRequest, CompositionResponse } from '../api/client';
import type { CreatedProduct, ProductNameCheck } from '../api/productTypes';
import { errorDetail, toApiError } from '../utils/apiError';
import type { Ingredient, MealType, UnitOfMeasure } from '../types';
import { loadActualPrices, loadBought, loadActualQty, refreshBoughtFromServer, BOUGHT_SYNC_SOFT_TIMEOUT_MS } from '../utils/tripStaging'; // transparency-п.3 + KB-15
import { pluralize } from '../utils/pluralize';
import { readCachedTripDetail } from '../offline/tripDetailCache';

import { useConfirm } from './ConfirmDialog'; // Fix-6 (п.7)
import { useToast } from './ToastProvider';
import { parseAmount } from './AddMealModal';
import {
  applyLocalComposition,
  composeCompositionResponse,
  CompositionTimeoutError,
  enqueueCompositionWrite,
  forgetComposition,
  hasPendingComposition,
  isOfflineLikeError,
  loadCompositionSnapshot,
  loadCompositionSnapshotMap,
  planCostOf,
  withCompositionTimeout,
} from './mealCompositionOffline';

/**
 * k388: сколько ждать сервер при загрузке состава. Без лимита fetch в браузере
 * висит минутами — модуль стояла в «Загрузка…» при живом телефоне без сети.
 */
const LOAD_TIMEOUT_MS = 8000;
/** Сколько ждать сервер при сохранении, прежде чем считать, что сети нет. */
const SAVE_TIMEOUT_MS = 8000;

/** Пометка офлайн-загрузки: показать человеку, что ввод не потерян. */
export interface OfflineNotice {
  /** текст-объяснение («Нет сети: снимок от …») */
  text: string;
}

export interface Props {
  tripId: string;
  mealId: string;
  isAdmin?: boolean;
  onClose: () => void;
  onSaved?: () => void;
  onEditCatalogRecipe?: (recipeId: string) => void;
}
export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Завтрак', LUNCH: 'Обед', DINNER: 'Ужин', SNACK: 'Перекус',
};
export type DraftState = 'RECIPE' | 'SCALED' | 'EXTRA' | 'EXCLUDED' | 'REMOVED';
interface RowDraft {
  state: DraftState;
  amount?: number;
  extraAmount?: number;
  unit?: UnitOfMeasure;
}
interface SubstDraft {
  fromIngredientId: string;
  toIngredientId: string;
  ratio: number;
}
export function fmtQty(n: number | null | undefined, unit?: UnitOfMeasure | null): string {
  if (n == null || isNaN(n)) return '—';
  return unit ? humanize(n, unit) : n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}
export function ratioFromAmount(derived: number | null | undefined, newAmount: number): number {
  const d = Number(derived ?? 0);
  if (!(d > 0)) return 1;
  return Math.round((newAmount / d) * 10000) / 10000;
}
/**
 * Категория продукта в ответе `/product-categories`.
 *
 * Задача «убрать any»: раньше здесь был `(c: any)`, и `c.nmae` вместо `c.name`
 * дал бы тихо пустое название категории, а не ошибку компиляции.
 */
interface ProductCategoryRow {
  id: string | number;
  name?: string | null;
}

/**
 * Возвращаемое значение ВЫВОДИТСЯ из объекта (см. возврат в конце функции),
 * а не объявляется как any: иначе вью молча читала бы несуществующее поле.
 */
export function useMealCompositionModal({ tripId, mealId, isAdmin = false, onClose, onSaved, onEditCatalogRecipe }: Props) {
  const { showError } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm(); // Fix-6 (п.7)
  const [server, setServer] = useState<CompositionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [extraRows, setExtraRows] = useState<Array<{ ingredientId: string; name: string; unit: UnitOfMeasure; amount: number; categoryId?: string }>>([]);
  const [substitutes, setSubstitutes] = useState<SubstDraft[]>([]);
  /** Замены, которые надо убрать из сохранённого состава (после сохранения они приходят с сервера). */
  const [removedSubs, setRemovedSubs] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<ProblemDetail | null>(null);
  /** k388: сохранено в очередь (дослать при появлении сети) — «Сохранено офлайн». */
  const [queued, setQueued] = useState(false);
  /**
   * k581: прайсы похода для пересчёта плана. У офлайн-снимка состава их нет
   * (Dexie хранит только ответ composition) — план остаётся серверным.
   */
  const prices = useMemo(() => readCachedTripDetail(tripId)?.bundle.prices ?? [], [tripId]);
  /** k388: состав показан из запомненного снимка, сервер не ответил. */
  const [offlineNotice, setOfflineNotice] = useState<OfflineNotice | null>(null);
  const [products, setProducts] = useState<Ingredient[]>([]);
  const [addQuery, setAddQuery] = useState('');
  const [addSelected, setAddSelected] = useState<string>('');
  const [addAmount, setAddAmount] = useState<number | null>(null);
  const [mergeAsk, setMergeAsk] = useState<{ ingredientId: string; current: number; unit: UnitOfMeasure; wanted: number } | null>(null);
  const [addAsk, setAddAsk] = useState<{ name: string; unit: UnitOfMeasure; amount: number } | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [addAskCategory, setAddAskCategory] = useState<string>('');
  const [substOpenFor, setSubstOpenFor] = useState<string | null>(null);
  const [substTarget, setSubstTarget] = useState<string>('');
  const [substRatio, setSubstRatio] = useState('1');
  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setOfflineNotice(null);
    try {
      // k388: с таймаутом — иначе без сети модуль висит в «Загрузка…» до
      // победы fetch'а над сетевым стеком (это минуты).
      const data = await withCompositionTimeout(getMealComposition(tripId, mealId), LOAD_TIMEOUT_MS);
      if (data == null) {
        await loadOfflineSnapshot();
        return;
      }
      // Ответ сервера кладём поверх запомненного снимка похода: если правки
      // других приёмов ещё не досланы, сервер их не знает, и без наложения
      // они бы тихо откатились в UI.
      const { response } = await composeCompositionResponse(tripId, mealId, data, prices);
      setServer(response);
      setDrafts({});
      setExtraRows([]);
      setSubstitutes([]);
    } catch (err) {
      if (isOfflineLikeError(err)) {
        await loadOfflineSnapshot();
        return;
      }
      // Сервер ответил ошибкой: запомненный снимок всё равно не хуже пустоты,
      // но причину показываем (её не прячем за «офлайн»).
      const snapshot = await loadCompositionSnapshot(tripId, mealId);
      if (snapshot) setServer(snapshot);
      setLoadError(errorDetail(err) ?? 'Не удалось загрузить состав приёма');
    } finally {
      setLoading(false);
    }

    /** k388: сервер недоступен — показываем запомненный снимок вместо падения. */
    async function loadOfflineSnapshot() {
      const [snapshot, pending] = await Promise.all([
        loadCompositionSnapshot(tripId, mealId),
        hasPendingComposition(tripId),
      ]);
      if (snapshot) {
        setServer(snapshot);
        setDrafts({});
        setExtraRows([]);
        setSubstitutes([]);
        setOfflineNotice({
          text: pending
            ? 'Нет связи с сервером. Показан состав из памяти — с вашими правками, они ждут отправки.'
            : 'Нет связи с сервером. Показан состав из памяти — правки сохранятся в очередь.',
        });
        return;
      }
      // Состава никогда не открывали — рисовать нечего, но и «пусто» врать
      // нельзя: показываем честную причину.
      setLoadError('Нет связи с сервером, а состав этого приёма ещё не сохранён в памяти. '
        + 'Откройте его один раз при связи — дальше он будет доступен офлайн.');
    }
  }, [tripId, mealId, prices]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    void refreshBoughtFromServer(tripId, { timeoutMs: BOUGHT_SYNC_SOFT_TIMEOUT_MS });
  }, [tripId]);
  useEffect(() => {
    let cancelled = false;
    // Продукты для замены/добавки берём из САМОГО ПОХОДА: это снепшоты
    // ингредиентов блюд похода (trip-scoped), а не админский каталог.
    // Каталог /admin/products есть только у админа: у владельца похода он
    // отдавал 401, и список продуктов в модалках был пустой.
    getTripRecipes(String(tripId))
      .then((recipes) => {
        if (cancelled) return;
        const byId = new Map<string, Ingredient>();
        for (const r of recipes) {
          for (const ing of r.ingredients ?? []) {
            const raw = ing.ingredient ?? null;
            const id = String(ing.ingredientId ?? raw?.id ?? '');
            const name = String(ing.ingredientName ?? raw?.name ?? '');
            if (!id || !name) continue;
            if (byId.has(id)) continue;
            byId.set(id, {
              id,
              name,
              unit: (raw?.unit ?? 'PCS') as UnitOfMeasure,
              category: categoryName((raw ?? {}) as Ingredient) as Ingredient['category'],
              packSize: raw?.packSize ?? null,
              pieceWeightG: raw?.pieceWeightG ?? null,
            } as unknown as Ingredient);
          }
        }
        setProducts([...byId.values()]);
      })
      .catch(() => {});
    // Каталог — обогащение (категории/фасовка) и только если доступен.
    api.get<Ingredient[] | { content?: Ingredient[] }>('/admin/products', { params: { size: '1000' } })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.content ?? []);
        if (!list.length) return;
        setProducts((prev) => {
          const byId = new Map(prev.map((p) => [String(p.id), p]));
          for (const p of list) {
            if (p.enabled === false) continue;
            const id = String(p.id);
            const old = byId.get(id);
            byId.set(id, { ...(old ?? {}), ...p, category: categoryName(p) as Ingredient['category'] } as Ingredient);
          }
          return [...byId.values()];
        });
      })
      .catch(() => {});
    api.get<ProductCategoryRow[] | { content?: ProductCategoryRow[] }>('/product-categories')
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res?.content ?? []);
        setCategories(list.map((c) => ({ id: String(c.id), name: String(c.name ?? '') })));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tripId]);
  const rows = useMemo(() => {
    // Заменённую исходную позицию не рисуем отдельной строкой: в макете замена
    // живёт одной строкой (имя меняется), а не двумя с двумя «Отменить замену».
    const replacedSources = new Set<string>([
      ...(server?.substitutions ?? [])
        .filter((s) => !removedSubs.includes(String(s.fromIngredientId)))
        .map((s) => String(s.fromIngredientId)),
      ...substitutes.map((s) => String(s.fromIngredientId)),
    ]);
    const base: Array<CompositionItem & { draft?: RowDraft }> = (server?.items ?? [])
      .filter((it) => drafts[String(it.ingredientId)]?.state !== 'REMOVED')
      .filter((it) => !replacedSources.has(String(it.ingredientId)))
      .map((it) => ({
        ...it,
        draft: drafts[String(it.ingredientId)],
      }));
    const known = new Set(base.map((b) => String(b.ingredientId)));
    for (const e of extraRows) {
      if (known.has(e.ingredientId)) continue;
      base.push({
        ingredientId: e.ingredientId, name: e.name, unit: e.unit,
        packSize: null, pieceWeightG: null, kcalPer100g: null,
        baseAmountPerServing: null, derivedAmount: null,
        effectiveAmount: e.amount, state: 'EXTRA', ratio: null, substitutedFrom: null,
        kcalTotal: 0,
        draft: { state: 'EXTRA', extraAmount: e.amount, unit: e.unit },
      });
    }
    return base;
  }, [server, drafts, extraRows, substitutes, removedSubs]);
  const effOf = useCallback((row: CompositionItem & { draft?: RowDraft }): number => {
    const d = row.draft;
    if (!d) return row.effectiveAmount;
    if (d.state === 'EXCLUDED' || d.state === 'REMOVED') return 0;
    // «Сбросить» возвращает RECIPE: показываем исходное количество из рецепта,
    // иначе в поле остаётся серверное (изменённое) значение, хотя сохранится
    // уже правильное.
    if (d.state === 'RECIPE') return row.derivedAmount ?? row.effectiveAmount;
    if (d.state === 'SCALED') return d.amount ?? row.effectiveAmount;
    if (d.state === 'EXTRA') return d.extraAmount ?? row.effectiveAmount;
    return row.effectiveAmount;
  }, []);
  const badgeOf = (row: CompositionItem & { draft?: RowDraft }): { text: string; tone: string } => {
    const d = row.draft;
    const state: DraftState = d?.state ?? row.state;
    if (state === 'EXCLUDED') return { text: 'исключено', tone: 'var(--danger)' };
    if (state === 'EXTRA') return { text: 'добавлено · фикс. кол-во', tone: 'var(--w1, var(--wave-300))' };
    if (state === 'SCALED') {
      const derived = row.derivedAmount ?? 0;
      const eff = effOf(row);
      const ratio = derived > 0 ? Math.round((eff / derived) * 100) / 100 : (d?.amount != null ? 1 : row.ratio ?? 1);
      void ratio;
      // В макете у изменённой строки один бейдж — «изменено», без множителя.
      return { text: 'изменено', tone: 'var(--fire, #d97706)' };
    }
    // Как в макете: у строки-замены один бейдж «замена» (направление в макете
    // не печатается, а «заменён → X» читалось наоборот).
    if (row.substitutedFrom) return { text: 'замена', tone: 'var(--w1, var(--wave-300))' };
    return { text: 'из рецепта', tone: 'var(--text-3)' };
  };
  const isDirty = Object.keys(drafts).length > 0 || extraRows.length > 0 || substitutes.length > 0;
  const resetDrafts = () => {
    setDrafts({});
    setExtraRows([]);
    setSubstitutes([]);
    setMergeAsk(null);
    setSubstOpenFor(null);
  };
  const requestClose = async () => {
    if (isDirty) {
      const ok = await confirm({
        title: 'Закрыть и потерять изменения?',
        tone: 'warning',
        confirmLabel: 'Потерять изменения',
        message: <>В составе приёма есть несохранённые правки — они будут потеряны безвозвратно.</>,
      });
      if (!ok) return;
    }
    onClose();
  };
  const setDraft = (ingId: string, patch: Partial<RowDraft> | null) => {
    setDrafts((prev) => {
      const next = { ...prev };
      if (patch === null) { delete next[ingId]; return next; }
      const existing = next[ingId] ?? {};
      next[ingId] = { ...existing, ...patch, state: patch.state ?? existing.state ?? 'SCALED' } as RowDraft;
      return next;
    });
  };
  const onQuantityChange = (row: CompositionItem, raw: string) => {
    const ingId = String(row.ingredientId);
    const n = parseAmount(raw);
    if (n == null || n < 0) return;
    if (row.state === 'EXTRA') {
      const serverExtra = extraRows.find((e) => e.ingredientId === ingId);
      if (serverExtra) setExtraRows((prev) => prev.map((e) => (e.ingredientId === ingId ? { ...e, amount: n } : e)));
      else setDraft(ingId, { state: 'EXTRA', extraAmount: n, unit: row.unit });
      return;
    }
    if (n === 0) { setDraft(ingId, { state: 'EXCLUDED' }); return; }
    setDraft(ingId, { state: 'SCALED', amount: n, unit: row.unit });
  };
  const toggleExclude = (row: CompositionItem) => {
    const ingId = String(row.ingredientId);
    const cur = drafts[ingId]?.state ?? row.state;
    // Возврат в рецепт — ЯВНЫЙ state RECIPE: просто удалить черновик нельзя,
    // у сохранённой строки row.state остаётся EXCLUDED, и в PUT снова уезжает
    // исключение (после сохранения «Вернуть» ничего не менял).
    if (cur === 'EXCLUDED') setDraft(ingId, { state: 'RECIPE' });
    else setDraft(ingId, { state: 'EXCLUDED' });
  };
  const resetRow = (row: CompositionItem) =>
    setDraft(String(row.ingredientId), row.state === 'RECIPE' ? null : { state: 'RECIPE' });
  const removeExtra = (row: CompositionItem) => {
    const ingId = String(row.ingredientId);
    const isDraftRow = extraRows.some((e) => e.ingredientId === ingId);
    setExtraRows((prev) => prev.filter((e) => e.ingredientId !== ingId));
    if (isDraftRow) {
      setDraft(ingId, null);
    } else {
      setDraft(ingId, { state: 'REMOVED' });
    }
  };
  const commitAdd = (prod: Ingredient, n: number) => {
    const ingId = String(prod.id);
    const existing = rows.find((r) => String(r.ingredientId) === ingId);
    if (existing) {
      if ((existing.draft?.state ?? existing.state) === 'EXTRA') {
        const se = extraRows.find((e) => e.ingredientId === ingId);
        if (se) setExtraRows((prev) => prev.map((e) => (e.ingredientId === ingId ? { ...e, amount: n } : e)));
        else setDraft(ingId, { state: 'EXTRA', extraAmount: n, unit: existing.unit });
      } else {
        setDraft(ingId, { state: 'SCALED', amount: n, unit: existing.unit });
      }
    } else {
      setExtraRows((prev) => [...prev, { ingredientId: ingId, name: prod.name, unit: prod.unit, amount: n }]);
    }
  };
  const addProduct = (confirmed = false) => {
    const n = addAmount;
    if (!addSelected || !(n != null && n > 0)) {
      showError('Укажите продукт и количество больше нуля');
      return;
    }
    const prod = products.find((p) => String(p.id) === addSelected);
    if (!prod) return;
    const ingId = String(prod.id);
    const existing = rows.find((r) => String(r.ingredientId) === ingId);
    if (existing && !confirmed) {
      const st = existing.draft?.state ?? existing.state;
      if (st === 'EXCLUDED') {
        setMergeAsk({ ingredientId: ingId, current: 0, unit: existing.unit, wanted: n });
        return;
      }
      setMergeAsk({ ingredientId: ingId, current: effOf(existing), unit: existing.unit, wanted: n });
      return;
    }
    commitAdd(prod, n);
    setAddSelected(''); setAddAmount(null); setAddQuery(''); setMergeAsk(null); setAddAsk(null);
  };
  const offerFreeTextAdd = () => {
    const n = addAmount;
    const q = addQuery.trim();
    if (!(q && n != null && n > 0)) return;
    const dup = extraRows.find((e) => e.name.toLowerCase() === q.toLowerCase());
    const unit: UnitOfMeasure = dup?.unit ?? 'PCS';
    if (dup) { commitAdd({ id: dup.ingredientId, name: dup.name, unit } as Ingredient, n); }
    else { setAddAsk({ name: q, unit, amount: n }); }
  };
  const applyFreeTextAdd = () => {
    if (!addAsk) return;
    const id = `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    setExtraRows((prev) => [...prev, {
      ingredientId: id, name: addAsk.name, unit: addAsk.unit, amount: addAsk.amount,
      categoryId: addAskCategory || categories[0]?.id,
    }]);
    setAddSelected(''); setAddAmount(null); setAddQuery(''); setMergeAsk(null); setAddAsk(null);
  };
  const openSubst = (row: CompositionItem) => {
    setSubstOpenFor(String(row.ingredientId));
    setSubstTarget('');
    setSubstRatio('1');
  };
  const commitSubst = (row: CompositionItem) => {
    const from = String(row.ingredientId);
    const to = substTarget;
    if (!to || to === from) { showError('Выберите продукт-цель замены'); return; }
    const r = parseAmount(substRatio);
    const target = products.find((p) => String(p.id) === to);
    const sameUnit = target && target.unit === row.unit;
    if (!sameUnit && !(r != null && r > 0 && r !== 1)) {
      showError('Единицы различаются: укажите коэффициент замены вручную');
      return;
    }
    setSubstitutes((prev) => [
      ...prev.filter((s) => s.fromIngredientId !== from),
      { fromIngredientId: from, toIngredientId: to, ratio: r != null && r > 0 ? r : 1 },
    ]);
    setSubstOpenFor(null);
  };
  const cancelSubst = (fromId: string) => {
    setSubstitutes((prev) => prev.filter((s) => s.fromIngredientId !== fromId));
    // Замена могла уже сохраниться: помечаем её на удаление, иначе после
    // сохранения «Отменить замену» ничего не делала (в buildPutBody она
    // продолжала приезжать с сервера).
    setRemovedSubs((prev) => (prev.includes(fromId) ? prev : [...prev, fromId]));
    // Возвращаем исходную позицию в рецепт и убираем приехавшую вместо неё.
    setDraft(fromId, { state: 'RECIPE' });
    const saved = (server?.substitutions ?? []).find((s) => String(s.fromIngredientId) === fromId);
    if (saved) setDraft(String(saved.toIngredientId), { state: 'REMOVED' });
  };
  const buildPutBody = (idMap: Map<string, string>): CompositionPutRequest => {
    const items: CompositionPutRequest['items'] = [];
    for (const row of rows) {
      const ingId = idMap.get(String(row.ingredientId)) ?? String(row.ingredientId);
      const d = row.draft;
      if (d?.state === 'REMOVED') continue;
      if (d?.state === 'EXCLUDED') { items.push({ ingredientId: ingId, state: 'EXCLUDED' }); continue; }
      if (d?.state === 'SCALED') {
        const eff = d.amount ?? row.effectiveAmount;
        const derivedBase = row.state === 'SCALED' ? (row.derivedAmount ?? eff) : (row.derivedAmount ?? eff);
        items.push({ ingredientId: ingId, state: 'SCALED', ratio: ratioFromAmount(derivedBase, eff) });
        continue;
      }
      if (d?.state === 'EXTRA') { items.push({ ingredientId: ingId, state: 'EXTRA', amount: d.extraAmount ?? row.effectiveAmount }); continue; }
      if (d?.state === 'RECIPE') { items.push({ ingredientId: ingId, state: 'RECIPE' }); continue; }
      if (row.state === 'SCALED') items.push({ ingredientId: ingId, state: 'SCALED', ratio: row.ratio ?? 1 });
      else if (row.state === 'EXTRA') items.push({ ingredientId: ingId, state: 'EXTRA', amount: row.effectiveAmount });
      else if (row.state === 'EXCLUDED') items.push({ ingredientId: ingId, state: 'EXCLUDED' });
      else items.push({ ingredientId: ingId, state: 'RECIPE' });
    }
    const subs = [...(server?.substitutions ?? [])
      .filter((s) => !removedSubs.includes(String(s.fromIngredientId)))
      .filter((s) => !substitutes.some((d) => d.fromIngredientId === String(s.fromIngredientId)))
      .map((s) => ({ fromIngredientId: String(s.fromIngredientId), toIngredientId: String(s.toIngredientId), ratio: s.ratio })),
      ...substitutes];
    return { items, substitutions: subs };
  };
  const resolveFreeRows = async (): Promise<Map<string, string> | null> => {
    const idMap = new Map<string, string>();
    const freeRows = extraRows.filter((e) => !/^\d+$/.test(String(e.ingredientId)));
    if (!freeRows.length) return idMap;
    if (!isAdmin) {
      setSaveProblem({
        status: 400, title: 'Новый продукт не сохранён', type: 'about:blank',
        detail: `«${freeRows.map((r) => r.name).join('», «')}» нет в справочнике. Добавлять новые продукты может только администратор — уберите позицию или попросите админа завести продукт.`,
      });
      return null;
    }
    for (const row of freeRows) {
      try {
        const chk = await api.get<ProductNameCheck>(
          `/admin/products/check-name?name=${encodeURIComponent(row.name)}&unit=${encodeURIComponent(row.unit)}`
        );
        if (chk?.duplicate && chk?.existingId != null) {
          if (chk.sameUnit === false) {
            setSaveProblem({
              status: 409, title: 'Новый продукт не сохранён', type: 'about:blank',
              detail: `Продукт «${row.name}» уже есть в справочнике с другой единицей измерения — выберите существующий продукт из списка.`,
            });
            return null;
          }
          idMap.set(row.ingredientId, String(chk.existingId));
          continue;
        }
        const categoryId = row.categoryId || categories[0]?.id;
        if (!categoryId) {
          setSaveProblem({
            status: 400, title: 'Новый продукт не сохранён', type: 'about:blank',
            detail: `Для продукта «${row.name}» не выбрана категория и справочник категорий пуст.`,
          });
          return null;
        }
        const created = await api.post<CreatedProduct>('/admin/products', {
          name: row.name, unit: row.unit, categoryId: Number(categoryId),
        });
        if (created?.id == null) throw { status: 500, detail: 'Сервер не вернул id созданного продукта' };
        idMap.set(row.ingredientId, String(created.id));
      } catch (err) {
        const e = toApiError(err);
        setSaveProblem({
          status: e.status ?? 500,
          title: e.title ?? `Не удалось завести продукт «${row.name}» в справочнике`,
          detail: errorDetail(err) ?? String(err),
          type: e?.type ?? 'about:blank',
        });
        return null;
      }
    }
    return idMap;
  };
  const affectedResetNames = (): string[] => {
    const ids = new Set<string>();
    for (const [id, d] of Object.entries(drafts)) {
      if (d.state === 'EXCLUDED' || d.state === 'REMOVED' || d.state === 'SCALED' || d.state === 'EXTRA') {
        ids.add(String(id));
      }
    }
    for (const s of substitutes) ids.add(String(s.fromIngredientId));
    if (ids.size === 0) return [];
    const prices = loadActualPrices(tripId);
    const bought = loadBought(tripId);
    const qty = loadActualQty(tripId);
    const touched = (id: string) =>
      prices[id]?.price != null ||
      [...bought].some(k => k === id || k.startsWith(`${id}@`)) ||
      qty[id] != null;
    const nameOf = (id: string) =>
      (server?.items ?? []).find(it => String(it.ingredientId) === id)?.name
      ?? extraRows.find(e => e.ingredientId === id)?.name
      ?? `#${id}`;
    return [...ids].filter(touched).map(nameOf);
  };
  const save = async () => {
    if (saving) return;
    const affected = affectedResetNames();
    if (affected.length > 0) {
      const ok = await confirm({
        title: 'Сбросить введённый чек?',
        tone: 'warning',
        confirmLabel: 'Да, сохранить состав',
        message: (
          <>
            Правка состава сбросит введённый чек и отметки «взято» по{' '}
            {affected.length} {pluralize(affected.length, ['позиции', 'позициям', 'позициям'])}:{' '}
            <b>{affected.join(', ')}</b>. Другое количество — другая цена: суммы придётся
            ввести заново на этапе «Чеки и итог» ④. Продолжить?
          </>
        ),
      });
      if (!ok) return;
    }
    setSaving(true);
    setSaveProblem(null);
    setQueued(false);
    // Тело PUT собирается ДО похода в сеть: и для сервера, и для очереди оно
    // одно и то же (никакого «офлайн-формата» нет).
    let body = buildPutBody(new Map());

    /**
     * k1651: правка уходит в очередь, даже если сеть уже есть.
     *
     * Прямой PUT безопасен только на свежем онлайн-снимке без недосланных
     * правок. Если модуль открылся офлайн (`offlineNotice`) или у похода уже
     * есть недосланные правки состава, тело построено от устаревшей базы:
     * прямой PUT затрёт чужие онлайн-правки. Тогда тем же телом пишем в очередь,
     * а реплей при досылке сольёт по ключам.
     */
    const enqueueInstead = async (reason: 'offline' | 'pending') => {
      const before = server ?? buildBaseFromRows();
      try {
        const local = await applyLocalComposition({ tripId, mealId, body, before, prices });
        await enqueueCompositionWrite({ tripId, mealId, body, local, before });
        setServer(local);
        setDrafts({});
        setExtraRows([]);
        setSubstitutes([]);
        setQueued(true);
        setOfflineNotice({
          text: reason === 'offline'
            ? 'Нет связи: состав сохранён в очередь — уйдёт на сервер, как только появится сеть.'
            : 'Есть неотправленные правки состава: эта тоже сохранена в очередь, чтобы не затереть их на сервере.',
        });
        onSaved?.();
      } catch (queueErr) {
        // Очередь недоступна (приватный режим/квота): не показываем «сохранено».
        const e = toApiError(queueErr);
        setSaveProblem({
          status: e.status ?? 503,
          title: 'Не удалось сохранить состав',
          detail: 'Нет связи с сервером, а локальная очередь недоступна в этом браузере. '
            + 'Правки остались в модуле — не закрывайте её до появления связи.',
          type: 'about:blank',
        });
      }
    };

    try {
      // Уже есть офлайн-снимок или недосланные правки → только очередь.
      const reason: 'offline' | 'pending' | null = offlineNotice != null
        ? 'offline'
        : (await hasPendingComposition(tripId)) ? 'pending' : null;
      if (reason) {
        await enqueueInstead(reason);
        return;
      }
      const idMap = await withCompositionTimeout(resolveFreeRows(), SAVE_TIMEOUT_MS);
      if (idMap == null) {
        // Свободные продукты без сети не завести (id выдаёт сервер) — уходят
        // в черновик, остальное сохранение продолжается.
        body = buildPutBody(new Map());
      } else {
        body = buildPutBody(idMap);
      }
      const fresh = await withCompositionTimeout(putMealComposition(tripId, mealId, body), SAVE_TIMEOUT_MS);
      // null = сервер не успел ответить: это та же «нет связи», но не TypeError,
      // поэтому помечаем причину нашим классом (isOfflineLikeError её узнаёт).
      if (fresh == null) throw new CompositionTimeoutError();
      const local = await applyLocalComposition({ tripId, mealId, body, before: fresh });
      setServer(local);
      setDrafts({});
      setExtraRows([]);
      setSubstitutes([]);
      setOfflineNotice(null);
      onSaved?.(); // refetch summary (T6-пайплайн)
    } catch (err) {
      if (!isOfflineLikeError(err)) {
        // Сервер ответил ошибкой — это НЕ офлайн: не прячем, не ставим в очередь
        // (иначе мусорная правка уедет на сервер и вернёт ту же ошибку).
        const e = toApiError(err);
        setSaveProblem({
          status: e.status ?? 500,
          title: e.title ?? 'Не удалось сохранить состав',
          detail: errorDetail(err) ?? 'Ошибка сохранения',
          type: e?.type ?? 'about:blank',
        });
        return;
      }
      // Сети нет: правка уходит в очередь синка — тем же телом PUT. Канал
      // записи один (SyncQueue), досылает существующий SyncManager при
      // возврате сети. Ввод при этом НЕ теряется: снимок показан и запомнен.
      await enqueueInstead('offline');
    } finally {
      setSaving(false);
    }
  };

  /**
   * Ответ-заглушка для офлайн-ветки, когда серверного снимка ещё нет в памяти:
   * строки — из всего, что модуль уже знает (пусто бывает только на пустом
   * приёме, тогда и сохранять нечего).
   */
  const buildBaseFromRows = (): CompositionResponse => ({
    mealId,
    dayDate: '',
    mealType: 'LUNCH',
    people: 1,
    baseServings: 1,
    recipeId: '',
    recipeName: '',
    items: rows.filter((r) => r.draft?.state !== 'REMOVED'),
    substitutions: [],
    totals: { kcal: 0, weightGrams: 0, plannedCost: 0 },
  });
  const liveTotals = useMemo(() => {
    if (!server) return null;
    let kcal = 0, weightGrams = 0;
    for (const row of rows) {
      const qty = effOf(row);
      if (qty <= 0) continue;
      if (row.kcalPer100g != null) {
        const grams = row.unit === 'KG' ? qty * 1000
          : row.unit === 'PCS' || row.unit === 'PACK' ? qty * Number(row.pieceWeightG ?? 0)
          : qty * 1000; // L ≈ вода
        kcal += (grams / 100) * Number(row.kcalPer100g);
      }
      if (row.unit === 'KG') weightGrams += qty * 1000;
      else if (row.unit === 'PCS' || row.unit === 'PACK') weightGrams += qty * Number(row.pieceWeightG ?? 0);
    }
    // k581: план пересчитан по прайсам похода — тогда число живое. Прайсов нет:
    // число серверное, и честная пометка рядом — «может быть устаревшим».
    // количество — по черновику (как ккал выше): план живой ещё ДО сохранения.
    const plan = planCostOf(
      rows.map((r) => ({ ...r, effectiveAmount: effOf(r) })),
      prices,
      server.dayDate,
    );
    const planLive = prices.length > 0 && plan.covered;
    const plannedCost = planLive ? plan.plannedCost : server.totals.plannedCost;
    return {
      kcal: Math.round(kcal),
      weightGrams,
      planUnknown: !planLive,
      plannedCost,
    };
  }, [server, rows, effOf, prices]);
  const hasExtras = rows.some((r) => (r.draft?.state ?? r.state) === 'EXTRA');
  /**
   * k581: рядом с планом — «с сервера, может быть устаревшим». Условие:
   *  • снимок из памяти (offlineNotice) — открывался офлайн, у снимка нет прайсов;
   *  • снимок с плоским планом (planUnknown) — строки без цены;
   *  • есть черновик количества «плюс» — число заведомо расходится с серверным.
   * Честнее лишняя пометка, чем серверное число, выданное за пересчитанное.
   */
  const planStale = (liveTotals?.planUnknown === true && (isDirty || Boolean(offlineNotice)))
    || server?.planUnknown === true;
  return { planStale, queued, offlineNotice, loadCompositionSnapshotMap, forgetComposition, addAmount, addAsk, addAskCategory, addProduct, addQuery, addSelected, affectedResetNames, applyFreeTextAdd, badgeOf, buildPutBody, cancelSubst, categories, commitAdd, commitSubst, drafts, effOf, extraRows, hasExtras, isDirty, liveTotals, loadError, loading, mergeAsk, offerFreeTextAdd, onQuantityChange, openSubst, products, reload, removeExtra, requestClose, resetDrafts, resetRow, resolveFreeRows, rows, save, saveProblem, saving, server, setAddAmount, setAddAsk, setAddAskCategory, setAddQuery, setAddSelected, setCategories, setDraft, setDrafts, setExtraRows, setLoadError, setLoading, setMergeAsk, setProducts, setSaveProblem, setSaving, setServer, setSubstOpenFor, setSubstRatio, setSubstTarget, setSubstitutes, substOpenFor, substRatio, substTarget, substitutes, toggleExclude, confirm, confirmDialog, isAdmin, onEditCatalogRecipe, }; };

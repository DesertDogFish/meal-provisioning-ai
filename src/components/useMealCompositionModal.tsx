import { useCallback, useEffect, useMemo, useState } from 'react';

import type { ProblemDetail } from '../types/errors';
import { fetchMealComposition, saveMealComposition } from '../hooks/useMealCompositionApi';
import { fetchProductCategories } from '../hooks/useProductApi';
import { fetchAdminProducts } from '../hooks/useRecipeApi';
import { fetchTripRecipes } from '../hooks/useRecipesApi';
import { categoryName } from '../utils/format'; // Release-1.0: единый формат чисел
import type { CompositionItem, CompositionPutRequest, CompositionResponse } from '../api/client';
import type { CreatedProduct, ProductNameCheck } from '../api/productTypes';
import { errorDetail, toApiError } from '../utils/apiError';
import type { Ingredient, UnitOfMeasure } from '../types';
import { loadActualPrices, loadBought, loadActualQty, refreshBoughtFromServer, BOUGHT_SYNC_SOFT_TIMEOUT_MS } from '../utils/tripStaging'; // transparency-п.3 + KB-15
import { pluralize } from '../utils/pluralize';
import { readCachedTripDetail } from '../offline/tripDetailCache';

import { affectedResetNamesFor, buildBaseFromRows as buildBase, buildPutBody as buildPut, createRowActions, deriveRows, liveTotalsOf, resolveFreeRowsFor, type ExtraRow } from './mealCompositionModel'; // k1687 (R8)
import { parseAmount } from './AddMealModal';
import { useConfirm } from './ConfirmDialog'; // Fix-6 (п.7)
import { useToast } from './ToastProvider';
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
  decideSaveRoute,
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
// k1687 (R8): модель строки состава вынесена в compositionRowModel.ts — это чистый слой
// без состояния (количество с учётом черновика, бейдж состояния, форматирование).
// Реэкспорт сохраняет прежние импорты других модулей.
import {
  MEAL_TYPE_LABELS,
  fmtQty,
  ratioFromAmount,
  effectiveAmountOf,
  compositionTotals,
  badgeOf,
  type DraftState,
  type RowDraft,
} from './compositionRowModel';

export { MEAL_TYPE_LABELS, fmtQty, ratioFromAmount, badgeOf };
export type { DraftState, RowDraft };
/** Прежнее имя в этом файле: количество строки с учётом черновика. */
const effOf = effectiveAmountOf;
interface SubstDraft {
  fromIngredientId: string;
  toIngredientId: string;
  ratio: number;
}
/**
 * Возвращаемое значение ВЫВОДИТСЯ из объекта (см. возврат в конце функции),
 * а не объявляется как any: иначе вью молча читала бы несуществующее поле.
 */
export function useMealCompositionModal({ tripId, mealId, isAdmin = false, onClose, onSaved, onEditCatalogRecipe }: Props) {
  const { showError } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [server, setServer] = useState<CompositionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [extraRows, setExtraRows] = useState<ExtraRow[]>([]);
  const [substitutes, setSubstitutes] = useState<SubstDraft[]>([]);
  const [removedSubs, setRemovedSubs] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState<ProblemDetail | null>(null);
  const [queued, setQueued] = useState(false);
  const prices = useMemo(() => readCachedTripDetail(tripId)?.bundle.prices ?? [], [tripId]);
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
  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setOfflineNotice(null);
    try {
      const data = await withCompositionTimeout(fetchMealComposition(tripId, mealId), LOAD_TIMEOUT_MS);
      if (data == null) {
        await loadOfflineSnapshot();
        return;
      }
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
      const snapshot = await loadCompositionSnapshot(tripId, mealId);
      if (snapshot) setServer(snapshot);
      setLoadError(errorDetail(err) ?? 'Не удалось загрузить состав приёма');
    } finally {
      setLoading(false);
    }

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
    fetchTripRecipes(String(tripId))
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
    fetchAdminProducts<Ingredient>()
      .then((list) => {
        if (cancelled) return;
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
    fetchProductCategories()
      .then((list) => {
        if (cancelled) return;
        setCategories(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tripId]);
  const rows = useMemo(
    () => deriveRows({ server, drafts, extraRows, substitutes, removedSubs }),
    [server, drafts, extraRows, substitutes, removedSubs],
  );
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
  const { onQuantityChange, toggleExclude, resetRow, removeExtra, setDraft } = createRowActions({
    drafts, extraRows, setDrafts, setExtraRows, parseAmount,
  });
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
  };
  const commitSubst = (row: CompositionItem) => {
    const from = String(row.ingredientId);
    const to = substTarget;
    if (!to || to === from) { showError('Выберите продукт-цель замены'); return; }
    const target = products.find((p) => String(p.id) === to);
    if (target && target.unit !== row.unit) {
      showError('Единицы различаются: замена возможна только на продукт с той же единицей');
      return;
    }
    setSubstitutes((prev) => [
      ...prev.filter((s) => s.fromIngredientId !== from),
      { fromIngredientId: from, toIngredientId: to, ratio: 1 },
    ]);
    setSubstOpenFor(null);
  };
  const cancelSubst = (fromId: string) => {
    setSubstitutes((prev) => prev.filter((s) => s.fromIngredientId !== fromId));
    setRemovedSubs((prev) => (prev.includes(fromId) ? prev : [...prev, fromId]));
    setDraft(fromId, { state: 'RECIPE' });
    const saved = (server?.substitutions ?? []).find((s) => String(s.fromIngredientId) === fromId);
    if (saved) setDraft(String(saved.toIngredientId), { state: 'REMOVED' });
  };
  const buildPutBody = (idMap: Map<string, string>) => buildPut({ rows, server, removedSubs, substitutes, idMap });
  const resolveFreeRows = () => resolveFreeRowsFor({ extraRows, isAdmin, categories, setSaveProblem });
  const affectedResetNames = () => affectedResetNamesFor({ drafts, substitutes, tripId, server, extraRows });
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
    let body = buildPutBody(new Map());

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
      const route = decideSaveRoute({
        offline: offlineNotice != null,
        pending: await hasPendingComposition(tripId),
      });
      if (route !== 'direct') {
        await enqueueInstead(route);
        return;
      }
      const idMap = await withCompositionTimeout(resolveFreeRows(), SAVE_TIMEOUT_MS);
      if (idMap == null) {
        body = buildPutBody(new Map());
      } else {
        body = buildPutBody(idMap);
      }
      const fresh = await withCompositionTimeout(saveMealComposition(tripId, mealId, body), SAVE_TIMEOUT_MS);
      if (fresh == null) throw new CompositionTimeoutError();
      const local = await applyLocalComposition({ tripId, mealId, body, before: fresh });
      setServer(local);
      setDrafts({});
      setExtraRows([]);
      setSubstitutes([]);
      setOfflineNotice(null);
      onSaved?.();
    } catch (err) {
      if (!isOfflineLikeError(err)) {
        const e = toApiError(err);
        setSaveProblem({
          status: e.status ?? 500,
          title: e.title ?? 'Не удалось сохранить состав',
          detail: errorDetail(err) ?? 'Ошибка сохранения',
          type: e?.type ?? 'about:blank',
        });
        return;
      }
      await enqueueInstead('offline');
    } finally {
      setSaving(false);
    }
  };

  const buildBaseFromRows = () => buildBase(mealId, rows);
  const liveTotals = useMemo(
    () => liveTotalsOf({ server, rows, prices }),
    [server, rows, prices],
  );
  const hasExtras = rows.some((r) => (r.draft?.state ?? r.state) === 'EXTRA');
  const planStale = (liveTotals?.planUnknown === true && (isDirty || Boolean(offlineNotice)))
    || server?.planUnknown === true;
  return { planStale, queued, offlineNotice, loadCompositionSnapshotMap, forgetComposition, addAmount, addAsk, addAskCategory, addProduct, addQuery, addSelected, affectedResetNames, applyFreeTextAdd, badgeOf, buildPutBody, cancelSubst, categories, commitAdd, commitSubst, drafts, effOf, extraRows, hasExtras, isDirty, liveTotals, loadError, loading, mergeAsk, offerFreeTextAdd, onQuantityChange, openSubst, products, reload, removeExtra, requestClose, resetDrafts, resetRow, resolveFreeRows, rows, save, saveProblem, saving, server, setAddAmount, setAddAsk, setAddAskCategory, setAddQuery, setAddSelected, setCategories, setDraft, setDrafts, setExtraRows, setLoadError, setLoading, setMergeAsk, setProducts, setSaveProblem, setSaving, setServer, setSubstOpenFor, setSubstTarget, setSubstitutes, substOpenFor, substTarget, substitutes, toggleExclude, confirm, confirmDialog, isAdmin, onEditCatalogRecipe, }; };

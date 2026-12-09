import { X } from 'lucide-react';
import { useState } from 'react';
import { humanize, packHint, humanizeWeight } from '../api/client';
import { formatRub } from '../utils/format'; // Release-1.0: единый формат чисел
import Modal from './Modal';
import { Button } from './Button';
import RecipeSearchSelect from './RecipeSearchSelect';
import PickProductModal from './composition/PickProductModal';
import AddProductModal from './composition/AddProductModal';
import CustomSelect from './CustomSelect'; // Fix-6 (п.1)
import { ProblemDetailAlert } from './ProblemDetailAlert';
import CompositionRows, { type CompositionRowModel } from './composition/CompositionRows';
import CompositionTotals from './composition/CompositionTotals';
import { useMealCompositionModal, MEAL_TYPE_LABELS, fmtQty, type DraftState } from './useMealCompositionModal';
import '../styles/meal-composition.css';

/** Подписи единиц для модалок состава. */
const UNIT_LABELS: Record<string, string> = { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' };
/** Склонение «человек» для подзаголовка: на 1/2–4 человека, на 5+ человек. */
function pluralPeople(n: number): string {
  const tail10 = n % 10;
  const tail100 = n % 100;
  if (tail10 === 1 && tail100 !== 11) return 'человека';
  if (tail10 >= 2 && tail10 <= 4 && (tail100 < 12 || tail100 > 14)) return 'человека';
  return 'человек';
}
/** Задача «убрать any»: тип vm выводится из хука, а не описывается руками. */
export type MealCompositionVm = ReturnType<typeof useMealCompositionModal>;
/** k328: пункт kebab-меню строки (иконка — только в меню). */
interface RowAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
  /** пункт живёт только в меню (на десктопе у него есть своя кнопка в ряду) */
  mobileOnly?: boolean;
}
/** k328: состояние раскрытого kebab-меню — id строки (ingredientId) или null. */
const EMPTY_MORE: string | null = null;
export default function MealCompositionModalView({ vm }: { vm: MealCompositionVm }) {
  const {
    addAmount,
    addAsk,
    addAskCategory,
    addProduct,
    addSelected,
    applyFreeTextAdd,
    badgeOf,
    cancelSubst,
    categories,
    commitSubst,
    effOf,
    hasExtras,
    isDirty,
    liveTotals,
    loadError,
    loading,
    mergeAsk,
    offerFreeTextAdd,
    onQuantityChange,
    offlineNotice,
    openSubst,
    planStale,
    products,
    queued,
    reload,
    removeExtra,
    requestClose,
    resetDrafts,
    resetRow,
    rows,
    save,
    saveProblem,
    saving,
    server,
    setAddAmount,
    setAddAsk,
    setAddAskCategory,
    setAddQuery,
    setAddSelected,
    setMergeAsk,
    setSaveProblem,
    setSubstOpenFor,
    setSubstRatio,
    setSubstTarget,
    substOpenFor,
    substRatio,
    substTarget,
    substitutes,
    toggleExclude,
    confirmDialog,
    isAdmin,
    onEditCatalogRecipe,
  } = vm;
  /** k1563: панель добавления продукта в макете скрыта за кнопкой — по умолчанию закрыта. */
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const compRows: CompositionRowModel[] = rows.map((row) => {
    const ingId = String(row.ingredientId);
    const d = row.draft;
    const state: DraftState = d?.state ?? row.state;
    const excluded = state === 'EXCLUDED';
    const eff = effOf(row);
    const badge = badgeOf(row);
    const subActive = substitutes.find((s) => s.fromIngredientId === ingId);
    const fromReplaced = (server?.substitutions ?? []).some((s) => String(s.fromIngredientId) === ingId) || !!subActive;
    const actions: CompositionRowModel['actions'] = [];
    // Как в макете #ov-comp: у исключённой позиции одна кнопка «Вернуть».
    if (state === 'EXCLUDED') actions.push({ label: 'Вернуть', onClick: () => toggleExclude(row) });
    if (state === 'SCALED') actions.push({ label: 'Сбросить', onClick: () => resetRow(row) });
    if (state === 'EXTRA') actions.push({ label: 'Удалить', onClick: () => removeExtra(row), danger: true });
    if (fromReplaced || subActive) actions.push({ label: 'Отменить замену', onClick: () => cancelSubst(ingId) });
    // Строка-приёмник замены: тоже даём отменить (у неё на сервере нет своего
    // fromIngredientId, поэтому ищем замену по toIngredientId).
    const incomingSub = (server?.substitutions ?? []).find((s) => String(s.toIngredientId) === ingId)
      ?? substitutes.find((s) => String(s.toIngredientId) === ingId);
    if (incomingSub && !fromReplaced) {
      const sourceId = String(incomingSub.fromIngredientId);
      actions.push({ label: 'Отменить замену', onClick: () => cancelSubst(sourceId) });
    }
    if ((state === 'RECIPE' || state === 'SCALED') && !fromReplaced) actions.push({ label: 'Исключить', onClick: () => toggleExclude(row) });
    return {
      id: ingId, name: row.name, state, excluded, replaced: fromReplaced, grams: eff, unit: row.unit,
      badgeText: subActive ? `замена → ${products.find((p) => String(p.id) === subActive.toIngredientId)?.name ?? '?'}` : badge.text,
      badgeTone: badge.tone, hint: packHint(row), actions,
      onQuantityChange: (v) => onQuantityChange(row, v),
      onPick: (state === 'RECIPE' || state === 'SCALED') && !fromReplaced ? () => openSubst(row) : undefined,
    };
  });
  return (
    <Modal onClose={() => void requestClose()}>
      <div className="modal meal-comp-modal" role="dialog" aria-label="Состав блюда">
        <div className="modal-head flex items-start justify-between gap-3">
          <div>
            <div className="modal-title">
              {server?.recipeName || 'Состав блюда'}
              <span className="dirty-dot" hidden={!isDirty} data-testid="dirty-dot" title="Изменения не сохранены">●</span>
            </div>
            {server && (
              <div className="modal-sub">
                {server.dayDate ? `${new Date(`${server.dayDate}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ` : ''}
                {MEAL_TYPE_LABELS[server.mealType]}
                {server.people ? ` · на ${server.people} ${pluralPeople(server.people)}` : ''}
              </div>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={() => void requestClose()} aria-label="Закрыть"><X size={18} /></Button>
        </div>
        {/* k1563: пояснение «правки только к этому приёму» убрано — в макете #ov-comp
            его нет. Добавление продукта спрятано за кнопкой внизу списка, как
            .comp-foot-add в макете. */}
        {offlineNotice && !loading && (
          <p
            className="text-xs mb-3 px-2 py-1.5 rounded"
            data-testid="composition-offline-banner"
            role="status"
            style={{ background: 'color-mix(in srgb, var(--fire, #d97706) 12%, transparent)', color: 'var(--text)' }}
          >
            {offlineNotice.text}
          </p>
        )}
        {loading && <p className="py-6 text-center" style={{ color: 'var(--muted)' }}>Загрузка состава…</p>}
        {loadError && !loading && (
          <div className="mb-3">
            <p style={{ color: 'var(--danger)' }}>{loadError}</p>
            <Button variant="ghost" size="sm" onClick={() => void reload()}>Повторить</Button>
          </div>
        )}
        {!loading && server && (
          <>
            <CompositionRows rows={compRows} />
            {substOpenFor && (() => {
              const row = rows.find((r) => String(r.ingredientId) === substOpenFor);
              if (!row) return null;
              return (
                <PickProductModal
                  rowName={row.name}
                  unit={row.unit}
                  replaceAmount={(() => {
                    const qty = Number(row.effectiveAmount ?? 0);
                    if (row.unit === 'KG') return `${Math.round(qty * 1000)} г`;
                    if (row.unit === 'L') return `${Math.round(qty * 1000)} мл`;
                    return `${qty} ${UNIT_LABELS[row.unit] ?? ''}`.trim();
                  })()}
                  options={products
                    .filter((p) => String(p.id) !== substOpenFor)
                    .map((p) => ({ id: String(p.id), name: p.name, hint: p.category }))}
                  target={substTarget}
                  ratio={substRatio}
                  onTarget={setSubstTarget}
                  onRatio={setSubstRatio}
                  onCommit={() => commitSubst(row)}
                  onClose={() => setSubstOpenFor(null)}
                />
              );
            })()}
            <div className="comp-foot-add">
              <Button variant="soft" size="sm" onClick={() => setAddPanelOpen(true)}>
                Добавить продукт в состав
              </Button>
            </div>
            {addAsk && (
              <div className="mt-2 mx-4 rounded-lg p-3 text-sm flex flex-wrap items-center gap-3" data-testid="add-new-confirm"
                   style={{ background: 'color-mix(in srgb, var(--w1, #0ea5e9) 10%, transparent)', color: 'var(--text)' }}>
                в составе нет продукта «{addAsk.name}» — добавить его позицией {fmtQty(addAsk.amount, addAsk.unit)}?
                {isAdmin ? (
                  <label className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                    Категория:
                    <span style={{ minWidth: 160 }}>
                      <CustomSelect
                        value={addAskCategory || categories[0]?.id || ''}
                        onChange={(v) => setAddAskCategory(v)}
                        options={categories.map((c) => ({ value: c.id, label: c.name }))}
                        ariaLabel="Категория нового продукта"
                      />
                    </span>
                  </label>
                ) : (
                  <span style={{ color: 'var(--muted)' }}>
                    (новый продукт сможет завести только администратор — при сохранении)
                  </span>
                )}
                <Button variant="primary" size="sm" onClick={applyFreeTextAdd}>Да, добавить</Button>
                <Button variant="ghost" size="sm" onClick={() => setAddAsk(null)}>Отмена</Button>
              </div>
            )}
            {mergeAsk && (
              <div className="mt-2 mx-4 rounded-lg p-3 text-sm flex flex-wrap items-center gap-3" data-testid="merge-confirm"
                   style={{ background: 'color-mix(in srgb, var(--fire, #d97706) 10%, transparent)', color: 'var(--text)' }}>
                {mergeAsk.current > 0
                  ? <>уже в составе ({fmtQty(mergeAsk.current, mergeAsk.unit)}) — установить {fmtQty(mergeAsk.wanted, mergeAsk.unit)}?</>
                  : <>продукт исключён — вернуть и установить количество {fmtQty(mergeAsk.wanted, mergeAsk.unit)}?</>}
                <Button variant="primary" size="sm" onClick={() => addProduct(true)}>Да, применить</Button>
                <Button variant="ghost" size="sm" onClick={() => setMergeAsk(null)}>Отмена</Button>
              </div>
            )}
            {addPanelOpen && (
              <AddProductModal
                mealLabel={server ? `${new Date(`${server.dayDate}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ${MEAL_TYPE_LABELS[server.mealType]}` : 'Приём пищи'}
                options={products.map((p) => ({ id: String(p.id), name: p.name, hint: p.category }))}
                value={addSelected}
                existingHint={(() => {
                  const inRows = rows.find((r) => String(r.ingredientId) === addSelected);
                  if (!inRows) return null;
                  const amt = inRows.effectiveAmount ?? 0;
                  if (!amt) return null;
                  const u = inRows.unit;
                  const shown = u === 'KG' || u === 'L' ? Math.round(amt * 1000) : amt;
                  return `уже в составе: ${shown} ${u === 'KG' ? 'г' : u === 'L' ? 'мл' : UNIT_LABELS[u] ?? ''}`;
                })()}
                unitLabel={UNIT_LABELS[products.find((p) => String(p.id) === addSelected)?.unit ?? 'PCS'] ?? 'шт'}
                amount={addAmount == null ? '' : String(addAmount)}
                onSelect={(id) => { setAddSelected(id); setMergeAsk(null); }}
                onAmount={(v) => {
                  const n = Number(String(v).replace(',', '.'));
                  setAddAmount(Number.isFinite(n) && n > 0 ? n : null);
                  setMergeAsk(null);
                }}
                onAdd={() => { addProduct(false); setAddPanelOpen(false); }}
                onClose={() => setAddPanelOpen(false)}
              />
            )}
            {liveTotals && (
              <CompositionTotals kcal={liveTotals.kcal} grams={liveTotals.weightGrams} people={server?.people} />
            )}
            {saveProblem && (
              <div className="mt-3">
                <ProblemDetailAlert problemDetail={saveProblem} onClose={() => setSaveProblem(null)} />
              </div>
            )}
            <div className="modal-foot flex items-center justify-end gap-3 mt-4">
              <span
                className="text-sm mr-auto"
                data-testid="composition-save-state"
                style={{ color: isDirty ? 'var(--fire, #d97706)' : queued ? 'var(--fire, #d97706)' : 'var(--text-3)' }}
              >
                {isDirty
                  ? 'Изменения не сохранены ●'
                  : queued
                    ? 'Сохранено офлайн — уйдёт при связи ●'
                    : 'Всё сохранено'}
              </span>
              <Button variant="ghost" onClick={resetDrafts} disabled={!isDirty} aria-label="Сбросить изменения">Сбросить</Button>
              <Button variant="primary" onClick={() => void save()} disabled={!isDirty || saving} aria-label="Сохранить состав">
                {saving ? 'Сохраняем…' : 'Сохранить'}
              </Button>
            </div>
          </>
        )}
        {confirmDialog}
      </div>
    </Modal>
  );
}

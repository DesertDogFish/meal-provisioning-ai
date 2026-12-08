import { Info, X } from 'lucide-react';
// @ts-nocheck
import { useState } from 'react';
// k328 (05.12.2026): MoreVertical — kebab строки (редкие действия), Replace —
// «Заменить» с текстом на десктопе и иконкой на телефоне, Ban — «Исключить».

import { humanize, packHint, humanizeWeight } from '../api/client';
import { formatRub } from '../utils/format'; // Release-1.0: единый формат чисел

import Modal from './Modal';
import { Button } from './Button';
import RecipeSearchSelect from './RecipeSearchSelect';
import ProductAddRow from './ProductAddRow';
import CustomSelect from './CustomSelect'; // Fix-6 (п.1)
import { ProblemDetailAlert } from './ProblemDetailAlert';
import CompositionRows, { type CompositionRowModel } from './composition/CompositionRows';
import CompositionTotals from './composition/CompositionTotals';
import { useMealCompositionModal, MEAL_TYPE_LABELS, fmtQty, type DraftState } from './useMealCompositionModal';
import '../styles/meal-composition.css';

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
  // k328: какое меню строки раскрыто (ровно одно за раз). Состояние локальное:
  // к логике состава не относится и сбрасывается вместе с модалкой.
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
    if (state === 'SCALED') actions.push({ label: 'Сбросить', onClick: () => resetRow(row) });
    if (state === 'EXTRA') actions.push({ label: 'Удалить', onClick: () => removeExtra(row), danger: true });
    if (fromReplaced || subActive) actions.push({ label: 'Отменить замену', onClick: () => cancelSubst(ingId) });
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
        {/* Шапка с контекстом дня/типа (§2.2) */}
        <div className="modal-head flex items-start justify-between gap-3">
          <div>
            <div className="modal-title">
              Состав блюда
              <span className="dirty-dot" hidden={!isDirty} data-testid="dirty-dot" title="Изменения не сохранены">●</span>
            </div>
            {server && (
              <div className="modal-sub">
                {/* Решение владельца 04.12.2026: подзаголовок был «День · 10 октября ·
                    Завтрак · Гречневая каша молочная · 5 человека» — три строки дубля
                    с кривым склонением. Оставляем самое полезное: дата · тип приёма. */}
                {server.dayDate ? `${new Date(`${server.dayDate}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ` : ''}
                {MEAL_TYPE_LABELS[server.mealType]}
              </div>
            )}
          </div>
          {/* U21: крестик — иконка приложения, а не текстовый глиф «✕» */}
          <Button variant="ghost" size="sm" onClick={() => void requestClose()} aria-label="Закрыть"><X size={18} /></Button>
        </div>

        <p className="text-xs mt-2 mb-3 flex items-start gap-1.5" style={{ color: 'var(--muted)' }}>
          <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          Правки применяются только к этому приёму — блюдо в справочнике не изменяется.
          {isAdmin && onEditCatalogRecipe && server && (
            <button
              type="button"
              className="underline ml-1"
              onClick={() => onEditCatalogRecipe(server.catalogRecipeId ?? server.recipeId)}
            >
              Изменить блюдо в справочнике
            </button>
          )}
        </p>

        {hasExtras && (
          <p className="text-xs mb-3 px-2 py-1.5 rounded" data-testid="extras-banner"
             style={{ background: 'color-mix(in srgb, var(--wave-400) 10%, transparent)', color: 'var(--muted)' }}>
            Добавленные позиции — фиксированное количество на приём, при смене людей не меняются.
            Люди редактируются на карточке приёма, не здесь.
          </p>
        )}

        {/* k388: без сети модуль показывает запомненный снимок и говорит об
            этом прямым текстом — иначе человек думает, что видит свежие данные. */}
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

            {/* Инлайн-раскрытие замены (§2.2) */}
            {substOpenFor && (() => {
              const row = rows.find((r) => String(r.ingredientId) === substOpenFor);
              if (!row) return null;
              const target = products.find((p) => String(p.id) === substTarget);
              const unitMismatch = target && target.unit !== row.unit;


  return (
                <div className="composition-panel mt-2 rounded-lg p-3" data-testid="subst-editor"
                     style={{ background: 'var(--elev)', border: '1px solid var(--border)' }}>
                  {/* k328: у панели замены был только лейбл поля — рядом со строкой
                      добавления два поисковых блока читались как один. Заголовок
                      панели даёт контекст «что это за поле» без дубля самого поля. */}
                  <h3 className="composition-panel__title text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>
                    Замена продукта
                  </h3>
                  <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1" style={{ minWidth: 220 }}>
                    <label className="block text-xs mb-1" style={{ color: 'var(--muted)' }}>
                      Заменить «{row.name}» на…
                    </label>
                    <RecipeSearchSelect
                      value={substTarget}
                      onChange={setSubstTarget}
                      options={products
                        .filter((p) => String(p.id) !== substOpenFor)
                        .map((p) => ({ value: String(p.id), label: p.name, imageUrl: p.imageUrl, hint: p.category }))}
                      placeholder="Найти продукт-цель…"
                      emptyText="Не найдено"
                      ariaLabel="Продукт-цель замены"
                    />
                    {unitMismatch && (
                      <p className="text-xs mt-1" style={{ color: 'var(--fire, #d97706)' }}>
                        единицы различаются: {row.unit} → {target!.unit} — коэффициент обязателен
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs mb-1" style={{ color: 'var(--muted)' }}>Коэфф.</label>
                    <input
                      type="text" inputMode="decimal" aria-label="Коэффициент замены"
                      value={substRatio}
                      onChange={(e) => setSubstRatio(e.target.value)}
                      className="w-20 px-2 py-1.5 rounded"
                      style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
                    />
                  </div>
                  <Button variant="primary" size="sm" onClick={() => commitSubst(row)}>Применить замену</Button>
                  <Button variant="ghost" size="sm" onClick={() => setSubstOpenFor(null)}>Отмена</Button>
                  </div>
                </div>
              );
            })()}

            {/* Строка добавления продукта. bugs-trip-menu-stage п.4: «составной
                искатель» (заголовок панели + сетка лейблов «Найти продукт в
                справочнике»/«Кол-во») заменён на общий простой блок ProductAddRow —
                одна строка «поиск + кол-во + добавить», как в создании блюда
                (RecipeIngredientsEditor); подтверждения (новый продукт / merge)
                остаются под строкой в той же панели. */}
            {/* k328: видимый заголовок над полем поиска + разделитель от таблицы:
                два блока с поиском (замена / добавление) больше не сливаются —
                оба обёрнуты .composition-panel с .composition-panel__title
                («Замена продукта» / «Добавить продукт в состав»). */}
            <div className="composition-panel mt-4 p-3 rounded-lg" style={{ background: 'var(--elev)', border: '1px solid var(--border)' }}>
              <h3 className="composition-panel__title text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>
                Добавить продукт в состав
              </h3>
              <ProductAddRow
                options={products.map((p) => ({ value: String(p.id), label: p.name, imageUrl: p.imageUrl, hint: `${p.category} · ${humanize(1, p.unit)}` }))}
                value={addSelected}
                onValueChange={(v) => { setAddSelected(v); setMergeAsk(null); }}
                onQueryChange={setAddQuery}
                amount={addAmount}
                onAmountChange={(v) => { setAddAmount(v); setMergeAsk(null); }}
                unit={products.find((p) => String(p.id) === addSelected)?.unit ?? 'PCS'}
                searchAriaLabel="Поиск продукта"
                searchPlaceholder="Название продукта…"
                searchEmptyText="Не найдено"
                amountAriaLabel="Количество добавляемого продукта"
                amountTestId="add-amount"
                onAdd={() => { if (addSelected) addProduct(false); else offerFreeTextAdd(); }}
                addAriaLabel="Добавить продукт в состав"
              >

            {/* Инлайн-предложение добавить набранное название как новый продукт (§2.2) */}
            {addAsk && (
              <div className="mt-2 rounded-lg p-3 text-sm flex flex-wrap items-center gap-3" data-testid="add-new-confirm"
                   style={{ background: 'color-mix(in srgb, var(--w1, #0ea5e9) 10%, transparent)', color: 'var(--text)' }}>
                в составе нет продукта «{addAsk.name}» — добавить его позицией {fmtQty(addAsk.amount, addAsk.unit)}?
                {isAdmin ? (
                  <label className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                    Категория:
                    {/* Fix-6 (п.1): нативный select — чужеродно; единый CustomSelect */}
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

            {/* Инлайн-подтверждение merge для уже присутствующего продукта */}
            {mergeAsk && (
              <div className="mt-2 rounded-lg p-3 text-sm flex flex-wrap items-center gap-3" data-testid="merge-confirm"
                   style={{ background: 'color-mix(in srgb, var(--fire, #d97706) 10%, transparent)', color: 'var(--text)' }}>
                {mergeAsk.current > 0
                  ? <>уже в составе ({fmtQty(mergeAsk.current, mergeAsk.unit)}) — установить {fmtQty(mergeAsk.wanted, mergeAsk.unit)}?</>
                  : <>продукт исключён — вернуть и установить количество {fmtQty(mergeAsk.wanted, mergeAsk.unit)}?</>}
                <Button variant="primary" size="sm" onClick={() => addProduct(true)}>Да, применить</Button>
                <Button variant="ghost" size="sm" onClick={() => setMergeAsk(null)}>Отмена</Button>
              </div>
            )}
              </ProductAddRow>
            </div>

            {/* Итоги live (§2.2) */}
            {liveTotals && (
              <CompositionTotals kcal={liveTotals.kcal} grams={liveTotals.weightGrams} />
            )}

            {saveProblem && (
              <div className="mt-3">
                <ProblemDetailAlert problemDetail={saveProblem} onClose={() => setSaveProblem(null)} />
              </div>
            )}

            {/* Одна commit-кнопка + сброс (§2.2) */}
            <div className="modal-foot flex items-center justify-end gap-3 mt-4">
              <span
                className="text-sm mr-auto"
                data-testid="composition-save-state"
                style={{ color: isDirty ? 'var(--fire, #d97706)' : queued ? 'var(--fire, #d97706)' : 'var(--muted)' }}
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
        {/* Fix-6 (п.7): брендовый диалог подтверждений */}
        {confirmDialog}
      </div>
    </Modal>
  );
}

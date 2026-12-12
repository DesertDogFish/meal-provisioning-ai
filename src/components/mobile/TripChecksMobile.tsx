import { useEffect, useMemo, useRef, useState } from 'react';

import type { TripView } from '../../utils/tripDerived';
import { checklistRowKey } from '../../utils/checklist';
import { enteredCheckTotal, roundMoney } from '../../utils/checkInput';
import { createRepeatGuard } from '../../utils/repeatGuard';
import { buildCheckRows, groupCheckRows, type CheckRow } from '../ChecksModel';
import { useConfirm } from '../ConfirmDialog';
import { checkMoneyTotals, money, APPROX_HINT_SHORT } from '../../utils/itogModel';
import { pluralize } from '../../utils/pluralize';
import { ScreenStateView } from '../ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';

import TripCheckRow from './TripCheckRow';

export interface TripChecksMobileProps {
  view: TripView;
  boughtSet: ReadonlySet<string>;
  /**
   * k1714: возвращает false, если сервер отклонил чек (409) и локальная запись
   * откачена — тогда строка чека возвращается к серверному значению.
   */
  onCommitActualTotal: (row: CheckRow, total: number | null) => Promise<boolean | void> | boolean | void;
  /** k1679: сохранённая «общая сумма чека» (null — считаем по позициям). */
  grandTotal?: number | null;
  /** k1679: сохранить/снять общую сумму (null → DELETE на сервере). */
  onCommitGrand?: (amount: number | null) => Promise<void> | void;
  /** «К магазину» из замка закупки (mock #lock-to-shop → setStage("shop")) */
  onStage: (s: 'store') => void;
}

/** Сумма в текст поля: «5 000» без float-хвостов, запятая как в макете. */
const grandToText = (v: number | null | undefined): string =>
  v != null && Number.isFinite(v) && v > 0 ? String(Math.round(v * 100) / 100).replace('.', ',') : '';

/** Сумма строки для поля чека (без ₽): «350» / «1 234,5». */
const totalText = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

/**
 * Мобильные «Чеки» — 1:1 provisions/design-lab/trip2.html (#v-checks):
 * .searchbar → .note-box (замок закупки) → .total-entry (сумма чека целиком)
 * → .hint → #checks-list (.grp-h + .row-item) → .sum «Итого по чекам».
 * Шапка и этапы — общие (.trip-header-glass/.stage-bar), здесь их нет (как в макете).
 *
 * Логика макета перенесена из renderChecks()/updateChecks() (trip2.html:639–686)
 * и обработчиков `<script>` (trip2.html:1189–1233): блокировка до конца закупки,
 * режим «общая сумма чека» с подтверждениями, тексты подсказок и итог (≈ пока
 * цены примерные, «нет данных» когда считать нечего).
 */
export default function TripChecksMobile({ view, boughtSet, onCommitActualTotal, grandTotal, onCommitGrand, onStage }: TripChecksMobileProps) {
  // k2116: офлайн-баннер над работающим экраном (как ② в TripSostavMobile).
  const { online } = useOffline();
  const [query, setQuery] = useState('');
  // Режим «общая сумма чека» — как S.grand/S.priceMode в макете. k1679: сумма
  // теперь СОХРАНЯЕТСЯ в походе (checksGrandTotal), поле инициализируется ею.
  const [grand, setGrand] = useState(() => grandToText(grandTotal));
  const [priceMode, setPriceMode] = useState<'items' | 'grand'>(
    grandToText(grandTotal) ? 'grand' : 'items',
  );
  const [grandHidden, setGrandHidden] = useState(false);
  // Серверное значение изменилось (reload/очистка) — поле догоняет.
  useEffect(() => {
    setGrand(grandToText(grandTotal));
    setPriceMode(grandToText(grandTotal) ? 'grand' : 'items');
  }, [grandTotal]);
  // Живые значения полей (обновляют итог/подсказки до сохранения на сервере).
  const [drafts, setDrafts] = useState<Record<string, number | null>>({});
  // k1714: поле строки uncontrolled; после 409 его надо пересоздать, чтобы оно
  // показало серверное значение, а не отклонённый ввод.
  const [resetTokens, setResetTokens] = useState<Record<string, number>>({});
  // P2-3: Enter и следующий blur — одно действие (один PUT/DELETE), не два.
  const sendGuard = useRef(createRepeatGuard()).current;
  const { confirm, dialog } = useConfirm();

  // Макет: renderChecks() берёт `!x.s.off` — исключённые из закупки позиции в
  // «Чеках» не показываются вовсе (в проде это view.visibleShopping с флагом
  // excluded; без фильтра список шире «Магазина» и чеки никогда не закрываются).
  const checkRows = useMemo(() => buildCheckRows(view), [view]);
  const all = useMemo(() => checkRows.filter(r => !r.excluded), [checkRows]);
  // P0 10.12.2026: исключённые позиции скрыты из ввода (как в макете), но их
  // сохранённые суммы (введены до исключения) не учитываются — говорим прямо.
  const excludedRows = useMemo(() => checkRows.filter(r => r.excluded), [checkRows]);
  const excludedWithSavedSum = excludedRows.filter(r => r.enteredUnitPrice != null).length;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter(r => r.ingredientName.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const groups = useMemo(() => groupCheckRows(rows, view), [rows, view]);

  const keyOf = (r: CheckRow) => String(r.ingredientId);
  const isBought = (r: CheckRow) => boughtSet.has(checklistRowKey({ ingredientId: r.ingredientId, needed: r.totalAmount }));
  const boughtCount = all.filter(isBought).length;
  const locked = all.length > 0 && boughtCount < all.length;

  // Сумма по строке: введённая (draft → сервер) либо из view после сохранения.
  const valueOf = (r: CheckRow): number | null => {
    const d = drafts[keyOf(r)];
    if (d !== undefined) return d;
    return enteredCheckTotal(r.enteredUnitPrice, r.totalAmount);
  };
  const grandNum = Number(grand.replace(',', '.'));
  const grandValue = Number.isFinite(grandNum) && grandNum > 0 ? grandNum : 0;
  const useGrand = priceMode === 'grand' && grandValue > 0;
  // Сумма и признак «примерно» — ЕДИНАЯ функция `checkMoneyTotals` (она же на
  // «Итоге» и веб-«Чеках»): введённые чеки → точная сумма, иначе план + «≈».
  // k1679: сохранённая общая сумма главнее построчных (они не прибавляются).
  const totals = checkMoneyTotals(all, drafts, useGrand ? grandValue : null);
  const pricedCount = all.filter(r => (valueOf(r) ?? 0) > 0).length;
  const approx = !useGrand && pricedCount === 0 && all.length > 0;
  const total = useGrand ? grandValue : totals.total;
  const totalLabel = approx || useGrand || pricedCount > 0 ? money(total, approx) : 'нет данных';

  const allPriced = all.length > 0 && pricedCount === all.length;
  const showTotalEntry = !locked && !(allPriced && !useGrand) && !grandHidden;

  const filledFiltered = rows.filter(r => (valueOf(r) ?? 0) > 0).length;
  const hintText = approx
    ? APPROX_HINT_SHORT
    : useGrand
      ? 'Введена общая сумма чека'
      : locked
        ? 'Чеки закрыты до конца закупки'
        : rows.length > 0 && filledFiltered === rows.length
          ? 'Все стоимости введены'
          : `Осталось ввести: ${rows.length - filledFiltered} из ${rows.length}`;
  const lockText = boughtCount === 0
    ? ' — в магазине ещё ничего не отмечено. Отметьте покупки, и сюда можно будет вписать суммы.'
    : ` — отмечено ${boughtCount} из ${all.length}, осталось ${all.length - boughtCount}. Закройте закупку, чтобы вписать суммы.`;

  /** Ввод по позиции (mock: input по [data-money]) — итог и подсказка живые. */
  const onDraft = (row: CheckRow, raw: string) => {
    if (useGrand) return;
    const n = Number(raw.replace(',', '.'));
    setDrafts(prev => ({ ...prev, [keyOf(row)]: Number.isFinite(n) && n > 0 ? roundMoney(n) : null }));
  };
  /** Сохранение суммы по позиции (blur / Enter) — как commitCheckTotal в проде. */
  const onCommit = async (row: CheckRow, raw: string) => {
    if (useGrand) return;
    const n = Number(raw.replace(',', '.'));
    const val = Number.isFinite(n) && n > 0 ? n : null;
    // P2-3: повтор того же значения (Enter → blur) не шлём второй раз
    if (sendGuard.isRepeat(keyOf(row), val == null ? 'null' : String(val))) return;
    setDrafts(prev => {
      const next = { ...prev };
      delete next[keyOf(row)];
      return next;
    });
    // k1714: 409 (позиция исключена) → серверное значение возвращается и в поле.
    const kept = await onCommitActualTotal(row, val);
    if (kept === false) {
      setResetTokens(prev => ({ ...prev, [keyOf(row)]: (prev[keyOf(row)] ?? 0) + 1 }));
    }
  };

  /** mock: клик в поле позиции в режиме общей суммы → диалог «Вернуться к позициям?» */
  const onRowFocus = async (row: CheckRow) => {
    if (!useGrand) return;
    const ok = await confirm({
      title: 'Вернуться к ценам по позициям?',
      message: `Сейчас сумма считается по общему чеку (${money(grandValue)}). Если начнёте вводить цены по позициям, общая сумма перестанет учитываться.`,
      confirmLabel: 'Вернуться к позициям',
      cancelLabel: 'Оставить общую сумму',
      tone: 'warning',
    });
    if (!ok) return;
    setPriceMode('items');
    setGrand('');
    setDrafts(prev => { const next = { ...prev }; delete next[keyOf(row)]; return next; });
    // k1679: вернулись к позициям — общая сумма снимается и на сервере.
    void onCommitGrand?.(null);
  };

  /** mock: change на #checks-grand — пусто → по позициям, иначе grand (с подтверждением). */
  const onGrandChange = async (raw: string) => {
    const v = Number(raw.replace(',', '.'));
    const val = Number.isFinite(v) && v > 0 ? v : 0;
    // Enter → blur присылают одно значение: второй запрос не нужен
    if (sendGuard.isRepeat('__grand__', String(val))) return;
    if (!val) {
      setGrand('');
      setPriceMode('items');
      // k1679: пусто = снять общую сумму (DELETE), снова считаем по позициям.
      void onCommitGrand?.(null);
      return;
    }
    if (pricedCount > 0 && priceMode !== 'grand') {
      const ok = await confirm({
        title: 'Заменить построчные цены общей суммой?',
        message: `Уже введено цен по позициям: ${pricedCount}. Общая сумма станет главной, а построчные цены учитываться не будут — сами значения не стираются, их можно вернуть.`,
        confirmLabel: 'Использовать общую сумму',
        cancelLabel: 'Оставить по позициям',
        tone: 'warning',
      });
      if (!ok) {
        setGrand('');
        return;
      }
    }
    setPriceMode('grand');
    setGrand(String(val));
    // k1679: сохраняем общую сумму в походе (главнее построчных чеков).
    void onCommitGrand?.(val);
  };

  /** mock: крестик #total-entry-close — свернуть блок общей суммы (значение остаётся). */
  const closeTotalEntry = () => {
    setGrandHidden(true);
  };

  return (
    <div className="m-trip m-checks" data-testid="m-trip-checks">
      <ScreenStateView offline={!online} />
      <div className="view">
        <div className="searchbar">
          <div className="search-wrap">
            {/* SVG дословно из trip2.html:281 */}
            <input className="inp" value={query} onChange={(e) => setQuery(e.target.value)}
                   placeholder="Найти позицию чека…" aria-label="Найти позицию чека" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
          </div>
        </div>

        {locked && (
          <div className="note-box" data-testid="checks-lock">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />
            </svg>
            <span><b>Чеки пока закрыты</b><span>{lockText}</span></span>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => onStage('store')}>К магазину</button>
          </div>
        )}

        {showTotalEntry && (
          <div className="total-entry" data-testid="checks-total-entry">
            <span className="lbl">Сумма чека целиком<br /><span className="hint">если не хотите вводить по позициям</span></span>
            <span>
              <input className="inp" inputMode="decimal" placeholder="₽" value={grand} disabled={locked}
                     aria-label="Сумма чека целиком"
                     onChange={(e) => setGrand(e.target.value)}
                     onBlur={(e) => void onGrandChange(e.target.value)} />
              <button type="button" className="icon-mini" aria-label="Свернуть ввод общей суммы" title="Свернуть"
                      onClick={closeTotalEntry}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </span>
          </div>
        )}

        <div className="hint" id="checks-left">{hintText}</div>

        {excludedRows.length > 0 && (
          <div className="hint" data-testid="checks-excluded-hint">
            Исключено из закупки: {excludedRows.length} {pluralize(excludedRows.length, ['позиция', 'позиции', 'позиций'])} — в чеках не учитываются.
            {excludedWithSavedSum > 0 && ` По ${excludedWithSavedSum} из них суммы сохранены — они тоже не учитываются.`}
          </div>
        )}

        <div id="checks-list">
          {groups.map(g => (
            <div key={g.category}>
              <div className="grp-h"><span>{g.category}</span><span className="manual-cnt">{g.items.length}</span></div>
              {g.items.map(r => (
                <TripCheckRow key={`${r.ingredientId}-${resetTokens[r.ingredientId] ?? 0}`}
                              row={r} locked={locked} grandMode={useGrand}
                              value={totalText(valueOf(r))}
                              onDraft={onDraft} onCommit={onCommit} onFocusRow={(row) => void onRowFocus(row)} />
              ))}
            </div>
          ))}
          <ScreenStateView
            empty={rows.length === 0}
            emptyNode={(
              <div className="empty">
                {locked ? 'Чеки закрыты: сначала отметьте покупки.' : 'Нет позиций для чека.'}
                <button type="button" className="btn btn-soft btn-sm" onClick={() => onStage('store')}>К магазину</button>
              </div>
            )}
          />
        </div>

        <div className="sum"><span>Итого по чекам</span><span data-testid="checks-total">{totalLabel}</span></div>
      </div>
      {dialog}
    </div>
  );
}

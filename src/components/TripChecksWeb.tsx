import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { checklistRowKey } from '../utils/checklist';
import { pluralize } from '../utils/pluralize';
import { createRepeatGuard } from '../utils/repeatGuard';
import type { TripView } from '../utils/tripDerived';
import { APPROX_HINT, checkMoneyTotals, money } from '../utils/itogModel';

import type { CheckRow } from './ChecksModel';
import { buildCheckRows, groupCheckRows } from './ChecksModel';
import { ScreenStateView } from './ScreenStateViews';
import { useOffline } from '../hooks/useOffline';

/** Сумма в текст поля: «5 000» без хвостов float, запятая как в макете. */
const grandToText = (v: number | null | undefined): string =>
  v != null && Number.isFinite(v) && v > 0 ? String(Math.round(v * 100) / 100).replace('.', ',') : '';

/** Сумма строки чека в текст поля (без порога: 0 и сохранённое значение тоже видны). */
const totalToText = (v: number | null | undefined): string =>
  v != null ? String(Math.round(v * 100) / 100).replace('.', ',') : '';

/** k1714: сервер отклонил сохранение чека (409) — поле и итог надо откатить. */
type CommitResult = Promise<boolean | void> | boolean | void;

/** k1181: чеки собраны из trip-web.html (renderChecks). */
export interface TripChecksWebProps {
  view: TripView;
  boughtSet: ReadonlySet<string>;
  onCommitActualTotal: (row: CheckRow, total: number | null) => CommitResult;
  /** k1679: сохранённая «общая сумма чека» (null — считаем по позициям). */
  grandTotal?: number | null;
  /** k1679: сохранить/снять общую сумму (null → DELETE на сервере). */
  onCommitGrand?: (amount: number | null) => Promise<void> | void;
}

export function TripChecksWeb({ view, boughtSet, onCommitActualTotal, grandTotal, onCommitGrand }: TripChecksWebProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [query, setQuery] = useState('');
  // Общая сумма чека — оверрайд всех позиций одним полем (как S.grand в макете).
  // k1679: инициализируется СОХРАНЁННЫМ значением похода и сохраняется на сервер.
  const [grand, setGrand] = useState(() => grandToText(grandTotal));
  const [priceMode, setPriceMode] = useState<'items' | 'grand'>(
    grandToText(grandTotal) ? 'grand' : 'items',
  );
  // Серверное значение изменилось (reload/очистка) — поле догоняет.
  useEffect(() => {
    setGrand(grandToText(grandTotal));
    setPriceMode(grandToText(grandTotal) ? 'grand' : 'items');
  }, [grandTotal]);
  // Локально введённые суммы: экран не ждёт пересборки view, иначе после
  // подтверждения поле и итог показывали старое значение.
  const [enteredTotals, setEnteredTotals] = useState<Record<string, number>>({});
  // P2-3: Enter и следующий за ним blur — одно действие, а не два запроса.
  const sendGuard = useRef(createRepeatGuard()).current;
  // k1714: поле чека uncontrolled (ввод свободный, без гонки с числом на каждый
  // символ), поэтому после 409 его DOM-значение надо вернуть руками.
  const rowInputs = useRef(new Map<string, HTMLInputElement>());

  // k1644 (ревью п.4): исключённые из закупки позиции в чеках не участвуют —
  // их не вводят, они не считаются в «вписано»/замке/итоге. Это поведение
  // мобильных чеков И макета (`renderChecks` → `inShop()`), раньше веб рисовал
  // их как вводимые и писал «вписано 6 из 18» по походу 2 (11 исключённых).
  const checkRows = useMemo(() => buildCheckRows(view), [view]);
  const all = useMemo(() => checkRows.filter(r => !r.excluded), [checkRows]);
  const excludedCount = checkRows.length - all.length;
  // P0 10.12.2026: у исключённых позиций мог остаться чек, введённый ДО исключения
  // (исторические данные). Он не учитывается — говорим об этом прямо, а не молчим.
  const excludedWithSavedSum = useMemo(
    () => checkRows.filter(r => r.excluded && r.enteredUnitPrice != null).length,
    [checkRows],
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter(r => r.ingredientName.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const groups = useMemo(() => groupCheckRows(rows, view), [rows, view]);
  // Итог — ОДНА формула на «② Состав», «④ Чеки» и «⑤ Итог» (`checkMoneyTotals`):
  // сумма введённых чеков, а пока их нет — плановая оценка с признаком «≈».
  // Считается по ВСЕМ неисключённым позициям (не по отфильтрованным поиском).
  const totals = useMemo(
    () => checkMoneyTotals(all, enteredTotals, priceMode === 'grand' ? Number(grand.replace(',', '.')) || null : null),
    [all, enteredTotals, grand, priceMode],
  );

  const isBought = (r: CheckRow) => boughtSet.has(checklistRowKey({ ingredientId: r.ingredientId, needed: r.totalAmount }));
  const boughtCount = all.filter(isBought).length;
  const locked = all.length > 0 && boughtCount < all.length;
  const grandValue = (() => {
    const n = Number(grand.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  })();
  const useGrand = grandValue > 0;
  // «вписано» — по всем неисключённым позициям, живо (локальный ввод), без поиска;
  // общая сумма чека покрывает все позиции.
  const filled = useGrand ? all.length : totals.priced;

  const commit = async (row: CheckRow, raw: string) => {
    if (useGrand) return; // режим общей суммы: позиции readOnly (как в макете)
    const n = Number(raw.replace(',', '.'));
    const value = Number.isFinite(n) && n > 0 ? n : null;
    // k1644 (P2-3): Enter + blur присылают одно значение — второй запрос лишний
    // (было PUT 200 + PUT 409, при очистке DELETE 204 + DELETE 409).
    if (sendGuard.isRepeat(String(row.ingredientId), value == null ? 'null' : String(value))) return;
    setPriceMode('items');
    setEnteredTotals((prev) => {
      const next = { ...prev };
      if (value != null) next[String(row.ingredientId)] = value;
      else delete next[String(row.ingredientId)];
      return next;
    });
    // k1714: false = сервер отклонил чек (409 EXCLUDED_FROM_SHOPPING) и уже
    // откатил свои данные. Локальную сумму убираем, итог пересчитывается из
    // серверных строк, а поле возвращаем к серверному значению — иначе оно
    // врало бы о сохранении до перезагрузки.
    const kept = await onCommitActualTotal(row, value);
    if (kept === false) {
      setEnteredTotals((prev) => {
        const next = { ...prev };
        delete next[String(row.ingredientId)];
        return next;
      });
      const el = rowInputs.current.get(String(row.ingredientId));
      if (el) el.value = totalToText(row.actualCost);
    }
  };

  /**
   * k1679: сохраняем общую сумму на сервере (Enter/blur — одно действие).
   * Пусто → DELETE: снова считаем по позициям. Это же делает итог «Итога»,
   * sticky-полосы, «Кто сколько» и печати (все читают moneyTotals).
   */
  const commitGrand = (raw: string) => {
    const n = Number(raw.replace(',', '.'));
    const value = Number.isFinite(n) && n > 0 ? n : null;
    if (sendGuard.isRepeat('__grand__', value == null ? 'null' : String(value))) return;
    if (value == null) setPriceMode('items');
    else setPriceMode('grand');
    void onCommitGrand?.(value);
  };

  // Макет trip-web.html:740 — общая сумма чека делает итог точным.
  const approx = !useGrand && totals.approx;
  const total: number = useGrand ? grandValue : totals.total;

  return (
    <div data-testid="trip-checks">
      <ScreenStateView offline={!online} />
      <div className="toolbar" style={{ margin: '0 0 12px' }}>
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Найти позицию чека…" aria-label="Найти позицию чека" />
        </div>
      </div>
      <div className="section-label">Чеки</div>
      <div className="panel">
        <div className="panel-head">
          <div className="panel-sub">вписано {filled} из {all.length} позиций</div>
        </div>
        {excludedCount > 0 && (
          <div className="hint" data-testid="checks-excluded-hint">
            Исключено из закупки: {excludedCount} {pluralize(excludedCount, ['позиция', 'позиции', 'позиций'])} — в чеках не учитываются.
            {excludedWithSavedSum > 0 && (
              <> По {excludedWithSavedSum} из них суммы уже сохранены — они тоже не учитываются.</>
            )}
          </div>
        )}
        {locked && (
          <div className="hint" id="checks-lock">
            Суммы можно вписать после закупки — отмечено {boughtCount} из {all.length}. Закройте закупку в магазине.
          </div>
        )}
        {groups.map(g => (
          <div key={g.category}>
            <div className="grp"><span>{g.category}</span><span className="grp-cnt">{g.items.length}</span></div>
            {g.items.map(r => (
              <div className="prow prow--plain" key={r.ingredientId}>
                <div>
                  <div className="prow-name">{r.ingredientName}</div>
                  <div className="prow-meta">{formatAmount(r.totalAmount, r.unit)} · {isBought(r) ? 'куплено' : 'не куплено'}</div>
                </div>
                <span className="num-cell">
                  {r.enteredUnitPrice == null && <span className="num-approx">примерно</span>}
                  <span className={'num' + (r.enteredUnitPrice == null ? ' num--approx' : '')}>
                    <input inputMode="decimal" placeholder="0"
                           ref={(el) => {
                             const key = String(r.ingredientId);
                             if (el) rowInputs.current.set(key, el);
                             else rowInputs.current.delete(key);
                           }}
                           defaultValue={totalToText(enteredTotals[String(r.ingredientId)] ?? r.actualCost)}
                           readOnly={useGrand}
                           aria-label={`Сумма: ${r.ingredientName}`}
                           onBlur={(e) => void commit(r, e.target.value)}
                           onKeyDown={(e) => { if (e.key === 'Enter') void commit(r, (e.target as HTMLInputElement).value); }} />
                    <span className="unit">₽</span>
                  </span>
                </span>
              </div>
            ))}
          </div>
        ))}
        {rows.length === 0 && <div className="empty">Нет позиций</div>}
        <div className="checks-grand">
          <div>
            <div className="checks-grand-title">Общая сумма чека</div>
            <div className="panel-sub">если по позициям вписывать не хотите</div>
          </div>
          <span className="num">
            <input id="checks-grand" inputMode="decimal" placeholder="0" value={grand}
                   onChange={(e) => { const v = e.target.value; setGrand(v); }}
                   onBlur={(e) => commitGrand(e.target.value)}
                   onKeyDown={(e) => { if (e.key === 'Enter') commitGrand((e.target as HTMLInputElement).value); }}
                   aria-label="Общая сумма чека" />
            <span className="unit">₽</span>
          </span>
        </div>
        {useGrand && (
          <div className="hint" data-testid="checks-grand-hint">
            Считается общая сумма чека — суммы по позициям остаются детализацией и не прибавляются.
            Очистите поле, чтобы вернуться к расчёту по позициям.
          </div>
        )}
        <div className="totalbar">
          {/* trip-web.html:772 — пока чеков нет, это ПЛАН, а не «итого по чекам» */}
          <span>{approx ? 'План закупки' : 'Итого по чекам'}</span>
          <b className="checks-sum">{total > 0 ? money(total, approx) : 'нет данных'}</b>
        </div>
        {approx && <div className="hint">{APPROX_HINT}</div>}
      </div>
    </div>
  );
}

export default TripChecksWeb;

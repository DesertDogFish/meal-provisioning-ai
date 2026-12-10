import { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { checklistRowKey } from '../utils/checklist';
import { pluralize } from '../utils/pluralize';
import { createRepeatGuard } from '../utils/repeatGuard';
import type { TripView } from '../utils/tripDerived';
import { APPROX_HINT, checkMoneyTotals, money } from '../utils/itogModel';

import type { CheckRow } from './ChecksModel';
import { buildCheckRows, groupCheckRows } from './ChecksModel';

/** k1181: чеки собраны из trip-web.html (renderChecks). */
export interface TripChecksWebProps {
  view: TripView;
  boughtSet: ReadonlySet<string>;
  onCommitActualTotal: (row: CheckRow, total: number | null) => Promise<void> | void;
}

export function TripChecksWeb({ view, boughtSet, onCommitActualTotal }: TripChecksWebProps) {
  const [query, setQuery] = useState('');
  // Общая сумма чека — оверрайд всех позиций одним полем (как S.grand в макете).
  const [grand, setGrand] = useState('');
  const [priceMode, setPriceMode] = useState<'items' | 'grand'>('items');
  // Локально введённые суммы: экран не ждёт пересборки view, иначе после
  // подтверждения поле и итог показывали старое значение.
  const [enteredTotals, setEnteredTotals] = useState<Record<string, number>>({});
  // P2-3: Enter и следующий за ним blur — одно действие, а не два запроса.
  const sendGuard = useRef(createRepeatGuard()).current;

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
  const totals = useMemo(() => checkMoneyTotals(all, enteredTotals), [all, enteredTotals]);

  const isBought = (r: CheckRow) => boughtSet.has(checklistRowKey({ ingredientId: r.ingredientId, needed: r.totalAmount }));
  const boughtCount = all.filter(isBought).length;
  const locked = all.length > 0 && boughtCount < all.length;
  // «вписано» — по всем неисключённым позициям, живо (локальный ввод), без поиска
  const filled = totals.priced;

  const commit = (row: CheckRow, raw: string) => {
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
    void onCommitActualTotal(row, value);
  };

  const grandNum = Number(grand.replace(',', '.'));
  const grandTotal = Number.isFinite(grandNum) && grandNum > 0 ? grandNum : 0;
  const useGrand = priceMode === 'grand' && grandTotal > 0;
  // Макет trip-web.html:740 — общая сумма чека делает итог точным.
  const approx = !useGrand && totals.approx;
  const total: number = useGrand ? grandTotal : totals.total;

  return (
    <div data-testid="trip-checks">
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
                           defaultValue={(() => { const v = enteredTotals[String(r.ingredientId)] ?? r.actualCost; return v != null ? String(Math.round(v * 100) / 100).replace('.', ',') : ''; })()}
                           aria-label={`Сумма: ${r.ingredientName}`}
                           onBlur={(e) => commit(r, e.target.value)}
                           onKeyDown={(e) => { if (e.key === 'Enter') commit(r, (e.target as HTMLInputElement).value); }} />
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
                   onChange={(e) => { const v = e.target.value; setGrand(v); setPriceMode(v.trim() ? 'grand' : 'items'); }}
                   aria-label="Общая сумма чека" />
            <span className="unit">₽</span>
          </span>
        </div>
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

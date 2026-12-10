import type { CheckRow } from '../../components/ChecksModel';
import { formatAmount } from '../../utils/calculations';

export interface TripCheckRowProps {
  row: CheckRow;
  /** сумма по позиции, введённая (draft/сервер) — как есть из макета («350») */
  value: string;
  /** закупка не закрыта: поля disabled, opacity .5 (mock updateChecks) */
  locked: boolean;
  /** режим «общая сумма чека»: поля readOnly, opacity .55 (mock updateChecks) */
  grandMode: boolean;
  onDraft: (row: CheckRow, value: string) => void;
  onCommit: (row: CheckRow, value: string) => void;
  onFocusRow: (row: CheckRow) => void;
}

/**
 * Строка мобильных «Чеков» — 1:1 trip2.html (#v-checks .row-item):
 * .row-name · .row-amt («кол-во + единица») · input.inp.money (сумма по чеку).
 * Состояния — из updateChecks(): disabled+opacity .5 при замке, readOnly+opacity .55
 * в режиме общей суммы; «куплено/не куплено» в макете на этом экране НЕТ.
 */
export default function TripCheckRow({ row, value, locked, grandMode, onDraft, onCommit, onFocusRow }: TripCheckRowProps) {
  return (
    <div className="row-item" data-testid="check-row">
      <div className="row-name">{row.ingredientName}</div>
      <div className="row-amt">{formatAmount(row.totalAmount, row.unit)}</div>
      <input className="inp money" inputMode="numeric" placeholder="₽"
             data-money={row.ingredientId}
             defaultValue={value}
             disabled={locked}
             readOnly={grandMode}
             aria-label={`Сумма: ${row.ingredientName}`}
             onInput={(e) => onDraft(row, e.currentTarget.value)}
             onFocus={(e) => { if (grandMode) { e.currentTarget.blur(); onFocusRow(row); } }}
             onBlur={(e) => onCommit(row, e.currentTarget.value)}
             onKeyDown={(e) => {
               if (e.key === 'Enter') {
                 onCommit(row, e.currentTarget.value);
                 e.currentTarget.blur();
               }
             }} />
    </div>
  );
}

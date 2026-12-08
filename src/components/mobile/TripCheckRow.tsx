import type { CheckRow } from '../../components/ChecksModel';
import { formatAmount } from '../../utils/calculations';

/** k1229: строка мобильных «Чеков» (trip2 .row-item). */
export default function TripCheckRow({ row, bought, onCommit }: { row: CheckRow; bought: boolean; onCommit: (row: CheckRow, v: string) => void }) {
  return (
    <div className="row-item" data-testid="check-row">
      <div className="row-body">
        <div className="row-name">{row.ingredientName}</div>
        <div className="row-meta">{formatAmount(row.totalAmount, row.unit)} · {bought ? 'куплено' : 'не куплено'}</div>
      </div>
      <span className="money-wrap">
        <input className="inp money" inputMode="decimal" placeholder="₽"
               defaultValue={row.enteredUnitPrice != null ? String(row.enteredUnitPrice).replace('.', ',') : ''}
               aria-label={`Сумма: ${row.ingredientName}`}
               onBlur={(e) => onCommit(row, e.target.value)}
               onKeyDown={(e) => { if (e.key === 'Enter') onCommit(row, (e.target as HTMLInputElement).value); }} />
      </span>
    </div>
  );
}

import { formatAmount } from '../../utils/calculations';

export interface SostavRowModel {
  ingredientId: string;
  name: string;
  category: string;
  needed: number;
  unit: string;
  excluded: boolean;
  manual: boolean;
  onToggle: () => void;
}

/** k1225: строка мобильного «Состава» (trip2 .prow 57, 44/1fr/auto). */
export default function TripSostavRow({ row, qtyText, onToggle }: { row: SostavRowModel; qtyText: string; onToggle: () => void }) {
  const amount = formatAmount(row.needed, row.unit);
  const unit = amount.replace(/^[\d\s,.]+/, '');
  return (
    <div className={'prow' + (row.excluded ? ' off' : '')} data-testid="sostav-row">
      <label className="chk-hit">
        <input className="chk" type="checkbox" checked={row.excluded} onChange={onToggle}
               aria-label={`Исключить: ${row.name}`} />
      </label>
      <div className="prow-body">
        <div className="prow-name">{row.name}</div>
        <div className="prow-meta">{row.category.toLowerCase()} · {row.manual ? 'добавлено вручную' : 'из рецептов'}</div>
      </div>
      <span className="num">
        <input value={qtyText} readOnly aria-label={`Количество: ${row.name}`} />
        <span className="unit">{unit}</span>
      </span>
    </div>
  );
}

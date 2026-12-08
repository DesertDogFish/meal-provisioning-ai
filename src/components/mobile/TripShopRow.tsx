import type { ChecklistGroup } from '../../utils/checklist';

export interface ShopRowProps {
  row: ChecklistGroup['rows'][number];
  bought: boolean;
  amount: string;
  onToggle: () => void;
}

/** k1227: строка мобильного «Магазина» (trip2 .row-item). */
export default function TripShopRow({ row, bought, amount, onToggle }: ShopRowProps) {
  return (
    <div className={'row-item' + (bought ? ' bought' : '')} data-testid="shop-row">
      <input className="cb" type="checkbox" checked={bought} onChange={onToggle}
             aria-label={`Куплено: ${row.name}`} />
      <div className="row-name">{row.name}</div>
      <button type="button" className="amt-btn" aria-label={`Изменить количество: ${row.name}`}>{amount}</button>
    </div>
  );
}

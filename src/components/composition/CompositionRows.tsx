import type { DraftState } from '../useMealCompositionModal';
import AmountInput from '../AmountInput';
import { Button } from '../Button';

export interface CompositionRowModel {
  id: string;
  name: string;
  state: DraftState;
  excluded: boolean;
  replaced: boolean;
  grams: number;
  unit: string;
  badgeText: string;
  badgeTone: string;
  subText?: string | null;
  hint?: string | null;
  actions: Array<{ label: string; onClick: () => void; danger?: boolean }>;
  onQuantityChange: (value: string) => void;
  onPick?: () => void;
}

/**
 * Строка состава — как `.comp-row` в макете #ov-comp: две линии (имя + бейдж,
 * ниже количество + действия), кнопки без иконок.
 */
export default function CompositionRows({ rows }: { rows: CompositionRowModel[] }) {
  return (
    <div className="comp-list" role="list" aria-label="Состав приёма">
      {rows.map((row) => (
        <div className="comp-row" role="listitem" key={row.id} data-row={row.id}
          style={{ opacity: row.excluded || row.replaced ? 0.55 : 1 }}>
          <div className="comp-line">
            <span className="comp-name" style={{ textDecoration: row.excluded ? 'line-through' : undefined }}>{row.name}</span>
            <span className="comp-badge" style={{ color: row.badgeTone }}>{row.subText ?? row.badgeText}</span>
          </div>
          <div className="comp-line comp-line--bottom">
            <div className="comp-qty">
              {row.excluded ? (
                <span className="qty-none">———</span>
              ) : (
                <AmountInput size="sm" value={row.grams} unit={row.unit}
                  onChange={(n) => row.onQuantityChange(String(n))}
                  ariaLabel={`Количество: ${row.name}`} testId={`qty-${row.id}`} />
              )}
            </div>
            <div className="comp-acts">
              {row.onPick && (
                <Button variant="ghost" size="sm" onClick={row.onPick} aria-label={`Заменить: ${row.name}`}>
                  Заменить
                </Button>
              )}
              {row.actions.map((a) => (
                <Button key={a.label} variant={a.danger ? 'danger' : 'ghost'} size="sm"
                  onClick={a.onClick} aria-label={`${a.label}: ${row.name}`}>
                  {a.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

import { Ban, Replace, Undo2 } from 'lucide-react';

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

/** k1205: строка состава — .comp-row (имя+бейдж | qty 44 | статус | действия 32). */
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
          <div className="comp-qty">
            {row.excluded ? (
              <span className="qty-none">———</span>
            ) : (
              <AmountInput size="sm" value={row.grams} unit={row.unit}
                onChange={(n) => row.onQuantityChange(String(n))}
                ariaLabel={`Количество: ${row.name}`} testId={`qty-${row.id}`} />
            )}
            {row.hint && <span className="comp-hint">{row.hint}</span>}
          </div>
          <div className="comp-acts">
            {(row.state === 'RECIPE' || row.state === 'SCALED') && !row.replaced && (
              <>
                {row.onPick && (
                  <Button variant="ghost" size="sm" onClick={row.onPick} aria-label={`Заменить: ${row.name}`}>
                    <Replace size={13} /> <span className="row-actions__label">Заменить</span>
                  </Button>
                )}
                {row.actions.map((a) => (
                  <Button key={a.label} variant={a.danger ? 'danger' : 'ghost'} size="sm"
                    onClick={a.onClick} aria-label={`${a.label}: ${row.name}`}>
                    {a.label === 'Исключить' ? <Ban size={15} /> : a.label === 'Сбросить' ? <Undo2 size={13} /> : null}
                    {a.label}
                  </Button>
                ))}
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

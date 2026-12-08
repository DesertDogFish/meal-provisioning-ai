import { humanizeWeight } from '../../api/client';

/** k1205: live-итоги состава (kcal + вес). */
export default function CompositionTotals({ kcal, grams }: { kcal: number; grams: number }) {
  return (
    <p className="mt-4 text-sm" data-testid="composition-totals" style={{ color: 'var(--muted)' }}>
      Итого на приём: {kcal} ккал · {humanizeWeight(grams)}
    </p>
  );
}

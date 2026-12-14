import { humanizeWeight } from '../../utils/format';

/**
 * Итоги состава — блок `.comp-totals` из макета (#ov-comp, trip-web.html):
 * две строки «На приём» / «На человека» на подложке bg-2 с линией сверху.
 * k1563: раньше это была одна строка текста «Итого на приём: …».
 */
export default function CompositionTotals({ kcal, grams, people }: { kcal: number; grams: number; people?: number }) {
  const perPerson = people && people > 0 ? people : 0;
  return (
    <div className="comp-totals" data-testid="composition-totals">
      <div className="tot-line">
        <span>На приём</span>
        <b>{kcal} ккал · {humanizeWeight(grams)}</b>
      </div>
      {perPerson > 0 && (
        <div className="tot-line">
          <span>На человека</span>
          <b>{Math.round(kcal / perPerson)} ккал · {humanizeWeight(grams / perPerson)}</b>
        </div>
      )}
    </div>
  );
}

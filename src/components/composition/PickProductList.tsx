export interface PickOption { id: string; name: string; hint?: string | null }

/** k1209: .picklist — строки выбора продукта (56px, radio-подсветка). */
export default function PickProductList({ options, selectedId, onPick }: {
  options: PickOption[]; selectedId: string; onPick: (id: string) => void;
}) {
  if (options.length === 0) return <div className="pick-empty">Не найдено</div>;
  return (
    <div className="picklist" role="listbox" aria-label="Продукты">
      {options.map((o) => (
        <button key={o.id} type="button" role="option" aria-selected={o.id === selectedId}
          className={`pick-row${o.id === selectedId ? ' is-active' : ''}`} onClick={() => onPick(o.id)}>
          <span className="pick-radio" aria-hidden />
          <span className="pick-info">
            <span className="pick-name">{o.name}</span>
            {o.hint && <span className="pick-hint">{o.hint}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

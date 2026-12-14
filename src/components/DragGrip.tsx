/** k2938: ручка перетаскивания строки меню — шесть точек, как в макете. */
export interface DragGripProps {
  className: string;
  /** Что именно тащим: «Перетащить X — в другой день или на другое место». */
  label: string;
  size?: number;
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
}

export function DragGrip({ className, label, size = 14, onPointerDown }: DragGripProps) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title="Перетащить"
      onPointerDown={onPointerDown}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" />
        <circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" />
        <circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" />
      </svg>
    </button>
  );
}

export default DragGrip;

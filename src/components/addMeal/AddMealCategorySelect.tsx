import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** k1203: дропдаун «Все категории» — .dd/.dd-btn 44/r12 из trip-web.html. */
export default function AddMealCategorySelect({ categories, value, onChange }: {
  categories: string[];
  value: string;
  onChange: (c: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div className="dd" ref={ref} data-open={open ? 'true' : 'false'}>
      <button type="button" className="dd-btn" aria-expanded={open} aria-label="Все категории"
        onClick={() => setOpen((v) => !v)}>
        <span>{value || 'Все категории'}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      <div className="dd-menu" hidden={!open} role="listbox" aria-label="Категории блюд">
        {['', ...categories].map((c) => (
          <button key={c || 'all'} type="button" role="option" className="dd-item"
            aria-selected={(value || '') === c}
            onClick={() => { onChange(c); setOpen(false); }}>
            {c || 'Все категории'}
          </button>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

import { formatDateInput, parseDateInput } from '../utils/dateInput';

export interface DateFieldProps {
  id?: string;
  label?: string;
  value: string; // ISO YYYY-MM-DD
  onChange: (iso: string) => void;
  ariaLabel?: string;
}

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const toIso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const isoToDate = (iso: string) => { const p = iso.split('-').map(Number); return p.length === 3 ? new Date(p[0], p[1] - 1, p[2]) : new Date(); };

/** k1201: поле даты с иконкой-календарём и поповером (шаблон .dp-field/.cal). */
export default function DateField({ id, label, value, onChange, ariaLabel }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => formatDateInput(value));
  const [cursor, setCursor] = useState(() => isoToDate(value));
  const root = useRef<HTMLDivElement>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  /** Календарь рендерим в портал: внутри модалки он обрезался её overflow. */
  useEffect(() => {
    if (!open || !root.current) return;
    const r = root.current.getBoundingClientRect();
    const width = 300;
    const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12));
    const top = r.bottom + 6 + 250 > window.innerHeight ? Math.max(12, r.top - 256) : r.bottom + 6;
    setPos({ top, left });
  }, [open]);

  useEffect(() => { setText(formatDateInput(value)); if (value) setCursor(isoToDate(value)); }, [value]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (root.current?.contains(t) || calRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const commitText = (raw: string) => {
    setText(raw);
    const iso = parseDateInput(raw);
    if (iso) onChange(iso);
  };

  const y = cursor.getFullYear(); const m = cursor.getMonth();
  const first = new Date(y, m, 1); const shift = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = Array.from({ length: shift + days }, (_, i) => (i < shift ? null : i - shift + 1));
  const selected = value ? isoToDate(value) : null;
  const today = new Date();

  return (
    <div className="field" ref={root}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="dp-field" onClick={() => setOpen(true)}>
        <input id={id} className="dp-input" type="text" inputMode="numeric" placeholder="ДД.ММ.ГГГГ"
          autoComplete="off" value={text} onChange={e => commitText(e.target.value)} aria-label={ariaLabel ?? label} />
        <button type="button" className="dp-icon" aria-label="Открыть календарь" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          <CalendarDays size={16} />
        </button>
      </div>
      {open && pos && createPortal(
        <div className="cal" role="dialog" aria-label="Календарь" ref={calRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 320 }}>
          <div className="cal-head">
            <div className="cal-month">{MONTHS[m]} {y}</div>
            <div className="cal-nav-group">
              <button type="button" className="cal-nav" aria-label="Предыдущий месяц" onClick={() => setCursor(new Date(y, m - 1, 1))}><ChevronLeft size={16} /></button>
              <button type="button" className="cal-nav" aria-label="Следующий месяц" onClick={() => setCursor(new Date(y, m + 1, 1))}><ChevronRight size={16} /></button>
            </div>
          </div>
          <div className="cal-grid">
            {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => <span key={d} className="cal-dow">{d}</span>)}
            {cells.map((d, i) => d === null ? <span key={`e${i}`} /> : (
              <button key={d} type="button" title={today.getDate() === d && today.getMonth() === m && today.getFullYear() === y ? 'Сегодня' : undefined} className={`cal-day${selected && selected.getDate() === d && selected.getMonth() === m && selected.getFullYear() === y ? ' is-selected' : ''}${today.getDate() === d && today.getMonth() === m && today.getFullYear() === y ? ' is-today' : ''}`}
                onClick={() => { onChange(toIso(y, m, d)); setOpen(false); }}>{d}</button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

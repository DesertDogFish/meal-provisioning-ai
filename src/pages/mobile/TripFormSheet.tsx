import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

import { lockBodyScroll, unlockBodyScroll } from '../../components/Modal';
import { homeDefaults, type TripFormData } from '../../components/TripForm';
import type { FieldError } from '../../types/errors';
import { humanizeFieldError } from '../../utils/validationMessages';
import { validateTrip } from '../../utils/validation';

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const parseIso = (value: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
};

const todayIso = () => new Date().toISOString().slice(0, 10);

/** «4 мая» — подпись дня в диапазоне (в макете так: «1 мая — 4 мая»). */
function dayMonth(value: string | null | undefined): string {
  const p = parseIso(value);
  if (!p) return '—';
  return `${p.d} ${MONTHS_GEN[p.m]}`;
}

function daysBetween(start: string, end: string): number {
  const a = parseIso(start);
  const b = parseIso(end);
  if (!a || !b) return 1;
  const diff = Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d);
  return Math.max(1, Math.round(diff / 86400000) + 1);
}

export interface TripFormSheetProps {
  title?: string;
  submitLabel?: string;
  initial?: Partial<TripFormData>;
  onSubmit: (data: TripFormData) => Promise<void> | void;
  onCancel: () => void;
  externalErrors?: FieldError[];
}

/**
 * k1237: мобильный «Новый поход» — 1:1 #ov из provisions/design-lab/m-trips.html:
 * нижний лист с полями Название → Даты (кнопка + подпись длительности) → Человек
 * (степпер) и подвалом Отмена/Создать. Даты выбираются во втором листе — #ov-cal
 * (месяц, годы, сетка дней, пресеты «Выходные / 3 дня / Неделя»).
 */
export default function TripFormSheet({
  title = 'Новый поход',
  submitLabel = 'Создать',
  initial,
  onSubmit,
  onCancel,
  externalErrors = [],
}: TripFormSheetProps) {
  const isEdit = Boolean(initial?.name);
  const defaults = useMemo(() => {
    const start = initial?.startDate || todayIso();
    const end = initial?.endDate || (() => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      return d.toISOString().slice(0, 10);
    })();
    return { start, end };
  }, [initial?.startDate, initial?.endDate]);

  const [name, setName] = useState(initial?.name ?? '');
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [people, setPeople] = useState(initial?.defaultPeople ?? 4);
  // k1672: режим похода - как в веб-форме; undefined = HIKE.
  const [kind, setKind] = useState<TripFormData['kind']>(initial?.kind);
  const applyHome = () => {
    const d = homeDefaults();
    setKind(d.kind);
    if (d.defaultPeople != null) setPeople(d.defaultPeople);
    if (d.startDate) setStartDate(d.startDate);
    if (d.endDate) setEndDate(d.endDate);
  };
  const [notes] = useState(initial?.notes ?? '');
  const [formErrors, setFormErrors] = useState<FieldError[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [calOpen, setCalOpen] = useState(false);

  // Esc закрывает верхний лист; фон не скроллится.
  useEffect(() => {
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (calOpen) setCalOpen(false); else onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); unlockBodyScroll(); };
  }, [calOpen, onCancel]);

  const errors = formErrors.length > 0 ? formErrors : externalErrors;
  const errorFor = (field: string) => errors.find(e => e.field === field);

  const submit = async () => {
    const data: TripFormData = { name: name.trim(), startDate, endDate, defaultPeople: people, notes, kind };
    const found = validateTrip(data);
    if (found.length > 0) { setFormErrors(found); return; }
    setFormErrors([]);
    setSubmitting(true);
    try { await onSubmit(data); } finally { setSubmitting(false); }
  };

  const busy = submitting;

  return createPortal(
    <>
      <div className="mp-sheet-overlay" onClick={onCancel}>
        <div
          className="mp-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="trip-form-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mp-sheet-h">
            <div>
              <div className="mp-sheet-title">{title}</div>
              <div className="mp-sheet-sub">{isEdit ? 'Меню и закупка сохранятся' : 'Дальше соберём меню и закупку'}</div>
            </div>
            <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onCancel}>
              <X size={20} aria-hidden />
            </button>
          </div>

          <div className="mp-sheet-b mp-trip-b">
            {errors.length > 0 && (
              <div role="alert" className="mp-trip-error">
                {errors.map((err, idx) => (
                  <p key={idx} data-field={err.field}>{humanizeFieldError(err)}</p>
                ))}
              </div>
            )}

            <div className="field">
              <label htmlFor="mp-trip-name">Название</label>
              <input
                id="mp-trip-name"
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); if (formErrors.length) setFormErrors([]); }}
                placeholder="Например, Ладога 2026"
                aria-invalid={Boolean(errorFor('name'))}
              />
            </div>

            <div className="field">
              <label>Режим</label>
              <div className="seg" role="group" aria-label="Режим похода">
                <button type="button" aria-pressed={(kind ?? 'HIKE') === 'HIKE'} onClick={() => setKind('HIKE')}>Поход</button>
                <button type="button" aria-pressed={kind === 'HOME'} onClick={applyHome}>Дом</button>
              </div>
            </div>

            <div className="field">
              <label>Даты</label>
              <button type="button" className="btn btn-soft mp-trip-dates" onClick={() => setCalOpen(true)}>
                <span>{dayMonth(startDate)} — {dayMonth(endDate)}</span>
                <span aria-hidden>▾</span>
              </button>
              <div className="row-meta">{daysBetween(startDate, endDate)} {daysBetween(startDate, endDate) === 1 ? 'день' : 'дня'}</div>
            </div>

            <div className="field">
              <label htmlFor="mp-trip-people">Человек</label>
              <div className="stepper">
                <button type="button" aria-label="Меньше" onClick={() => setPeople(p => Math.max(1, p - 1))}>−</button>
                <input
                  id="mp-trip-people"
                  type="number"
                  min={1}
                  max={30}
                  value={people}
                  onChange={(e) => setPeople(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                />
                <button type="button" aria-label="Больше" onClick={() => setPeople(p => Math.min(30, p + 1))}>+</button>
              </div>
            </div>
          </div>

          <div className="mp-sheet-f">
            <button type="button" className="btn btn-soft" onClick={onCancel}>Отмена</button>
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
              {busy ? 'Создаём…' : submitLabel}
            </button>
          </div>
        </div>
      </div>

      {calOpen && (
        <TripDatesSheet
          startDate={startDate}
          endDate={endDate}
          onClose={() => setCalOpen(false)}
          onApply={(s, e) => { setStartDate(s); setEndDate(e); setCalOpen(false); }}
        />
      )}
    </>,
    document.body,
  );
}

/** #ov-cal: календарь диапазона — месяц, годы, сетка дней и пресеты. */
function TripDatesSheet({
  startDate,
  endDate,
  onClose,
  onApply,
}: {
  startDate: string;
  endDate: string;
  onClose: () => void;
  onApply: (start: string, end: string) => void;
}) {
  const startParsed = parseIso(startDate) ?? { y: new Date().getFullYear(), m: new Date().getMonth(), d: 1 };
  const [cursor, setCursor] = useState({ y: startParsed.y, m: startParsed.m });
  const [start, setStart] = useState(startDate);
  const [end, setEnd] = useState(endDate);
  const [picking, setPicking] = useState(false);

  const years = useMemo(() => [cursor.y - 1, cursor.y, cursor.y + 1], [cursor.y]);
  const s = parseIso(start) ?? startParsed;
  const e = parseIso(end) ?? s;

  const shiftMonth = (delta: number) => {
    setCursor((c) => {
      const next = c.m + delta;
      if (next < 0) return { y: c.y - 1, m: 11 };
      if (next > 11) return { y: c.y + 1, m: 0 };
      return { y: c.y, m: next };
    });
  };

  const pickDay = (day: number) => {
    const value = iso(cursor.y, cursor.m, day);
    if (!picking) {
      setStart(value); setEnd(value); setPicking(true);
    } else {
      if (value >= start) setEnd(value); else { setEnd(start); setStart(value); }
      setPicking(false);
    }
  };

  const preset = (days: number) => {
    const base = parseIso(start) ?? startParsed;
    const from = new Date(Date.UTC(base.y, base.m, base.d));
    const to = new Date(from);
    to.setUTCDate(to.getUTCDate() + days - 1);
    setEnd(to.toISOString().slice(0, 10));
  };

  const first = new Date(cursor.y, cursor.m, 1);
  const shift = (first.getDay() + 6) % 7;
  const total = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: shift }, () => null),
    ...Array.from({ length: total }, (_, i) => i + 1),
  ];

  return (
    <div className="mp-sheet-overlay" onClick={onClose}>
      <div
        className="mp-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Даты похода"
        data-testid="trip-dates-sheet"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="mp-sheet-h">
          <div>
            <div className="mp-sheet-title">Даты похода</div>
            <div className="mp-sheet-sub">{dayMonth(start)} — {dayMonth(end)} · {daysBetween(start, end)} дн.</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <X size={20} aria-hidden />
          </button>
        </div>

        <div className="mp-sheet-b mp-cal-b">
          <div className="mp-cal-nav">
            <button type="button" className="icon-btn" aria-label="Предыдущий месяц" onClick={() => shiftMonth(-1)}>‹</button>
            <b style={{ fontSize: 15, fontWeight: 700 }}>{MONTHS_NOM[cursor.m]} {cursor.y}</b>
            <button type="button" className="icon-btn" aria-label="Следующий месяц" onClick={() => shiftMonth(1)}>›</button>
          </div>

          <div className="seg mp-cal-year" role="group" aria-label="Год">
            {years.map((y) => (
              <button key={y} type="button" aria-selected={cursor.y === y}
                      onClick={() => setCursor((c) => ({ ...c, y }))}>{y}</button>
            ))}
          </div>

          <div className="mp-cal-grid">
            {cells.map((day, idx) => {
              if (day == null) return <span key={`e${idx}`} />;
              const value = iso(cursor.y, cursor.m, day);
              const selected = value >= start && value <= end;
              return (
                <button
                  key={value}
                  type="button"
                  className={`mp-cal-day${selected ? ' is-selected' : ''}`}
                  onClick={() => pickDay(day)}
                  aria-pressed={selected}
                >{day}</button>
              );
            })}
          </div>

          <div className="seg mp-cal-pre" role="group" aria-label="Быстрый выбор">
            <button type="button" onClick={() => preset(2)}>Выходные</button>
            <button type="button" onClick={() => preset(3)}>3 дня</button>
            <button type="button" onClick={() => preset(7)}>Неделя</button>
          </div>
        </div>

        <div className="mp-sheet-f">
          <button type="button" className="btn btn-soft" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn-primary" onClick={() => onApply(start, end)}>Готово</button>
        </div>
      </div>
    </div>
  );
}

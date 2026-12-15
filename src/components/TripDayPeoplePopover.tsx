import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Границы степпера людей дня — как в макете trip2 (#pop-people). */
export const PEOPLE_MIN = 1;
export const PEOPLE_MAX = 20;

export interface TripDayPeoplePopoverProps {
  dayId: string;
  /** Номер дня для заголовка поповера: «День 2». */
  dayNumber: number;
  /** Фактическое число людей дня (day.effectivePeople). */
  people: number;
  /** Черновик значения на странице (useTripDetail.setDayPeopleOverride). */
  onChange: (value: string) => void;
  /** Сохранить день (useTripDetail.handleUpdateDayPeople). */
  onSave: (dayId: string, value: number) => void;
}

/**
 * k2938: чип «N чел» в заголовке дня и поповер «Человек в дне» (макет #pop-people).
 *
 * Чип — единственная точка входа: поповер привязан к нему, при открытии фокус уходит
 * на «+», при закрытии возвращается на чип. Закрытие без сохранения число не меняет:
 * черновик живёт здесь, а страница получает его только по «Сохранить».
 */
export function TripDayPeoplePopover({ dayId, dayNumber, people, onChange, onSave }: TripDayPeoplePopoverProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(people);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const minusRef = useRef<HTMLButtonElement>(null);
  /** Фокус ставим, когда портал реально отрисован (после вычисления pos). */
  const focusPending = useRef(false);

  const close = useCallback(() => {
    setOpen(false);
    chipRef.current?.focus();
  }, []);

  const place = useCallback(() => {
    const chip = chipRef.current;
    if (!chip) return;
    const r = chip.getBoundingClientRect();
    const width = Math.min(236, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    const height = 150;
    const below = r.bottom + 6;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 6) : below;
    setPos({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  // Фокус ставим только в момент открытия, иначе клик по «−» возвращал бы его на «+».
  useLayoutEffect(() => {
    if (!open || !pos || !focusPending.current) return;
    focusPending.current = false;
    if (people < PEOPLE_MAX) plusRef.current?.focus();
    else minusRef.current?.focus();
  }, [open, pos, people]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || chipRef.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onReflow = () => place();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, close, place]);

  const save = () => {
    onChange(String(draft));
    // k3452: число передаём явно. Раньше onSave читал dayPeopleOverride из замыкания
    // прошлого рендера и сохранял СТАРОЕ значение (PUT 200 без изменений).
    onSave(dayId, draft);
    close();
  };

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className="ppl-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={'Число людей в дне ' + dayNumber}
        data-testid={'m-people-chip-' + dayId}
        onClick={() => {
          if (open) { close(); return; }
          setDraft(people);
          focusPending.current = true;
          setOpen(true);
        }}
      >
        {people} чел
      </button>
      {open && pos && createPortal(
        <div
          ref={popRef}
          className="people-pop"
          role="dialog"
          aria-label={'Человек в дне ' + dayNumber}
          data-testid="m-people-pop"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          <div className="people-pop__title">День {dayNumber}</div>
          <div className="people-pop__row">
            <span className="people-pop__label">Человек</span>
            <div className="people-pop__stepper">
              <button ref={minusRef} type="button" className="people-pop__step" aria-label="Меньше человек"
                disabled={draft <= PEOPLE_MIN} onClick={() => setDraft((v) => Math.max(PEOPLE_MIN, v - 1))}>−</button>
              <span className="people-pop__val" data-testid="m-people-val">{draft}</span>
              <button ref={plusRef} type="button" className="people-pop__step" aria-label="Больше человек"
                disabled={draft >= PEOPLE_MAX} onClick={() => setDraft((v) => Math.min(PEOPLE_MAX, v + 1))}>+</button>
            </div>
          </div>
          <div className="people-pop__foot">
            <button type="button" className="btn btn-soft btn-sm" onClick={close}>Отмена</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={save}>Сохранить</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export default TripDayPeoplePopover;

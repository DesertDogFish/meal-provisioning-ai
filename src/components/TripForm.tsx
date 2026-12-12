import { useState } from 'react';

import { validateTrip } from '../utils/validation';
import { humanizeFieldError } from '../utils/validationMessages';
import type { FieldError } from '../types/errors';
import type { TripKind } from '../types';

import Modal from './Modal';
import DateField from './DateField';

export interface TripFormData {
  name: string;
  startDate: string;
  endDate: string;
  defaultPeople: number;
  notes: string;
  /** k1672: тип события; undefined = HIKE (обычный поход). */
  kind?: TripKind;
}

export const EMPTY_TRIP_FORM: TripFormData = {
  name: '', startDate: '', endDate: '', defaultPeople: 4, notes: '',
};

/** Сегодня и сдвиг в днях (UTC): дефолты домашней недели без импорта date-fns. */
export const isoToday = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** k1672: «Дом» - 2 человека и неделя от сегодня; «Поход» оставляет текущие значения. */
export const homeDefaults = (): Partial<TripFormData> => {
  const start = isoToday();
  return { kind: 'HOME', defaultPeople: 2, startDate: start, endDate: addDays(start, 7) };
};

interface TripFormProps {
  onSubmit: (data: TripFormData) => Promise<void> | void;
  onCancel: () => void;
  externalErrors?: { field: string; message: string }[];
  submitLabel?: string;
  title?: string;
  initial?: Partial<TripFormData>;
}

/** k1199: модалка «Новый поход» по trips-web.html (#ov-new). */
export function TripForm({ onSubmit, onCancel, externalErrors = [], submitLabel, title = 'Новый поход', initial }: TripFormProps) {
  const isEdit = Boolean(initial);
  const submitText = submitLabel ?? (isEdit ? 'Сохранить' : 'Создать поход');
  const [data, setData] = useState<TripFormData>({ ...EMPTY_TRIP_FORM, ...(initial ?? {}) });
  const [formErrors, setFormErrors] = useState<FieldError[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const patch = (partial: Partial<TripFormData>) => {
    setData(prev => ({ ...prev, ...partial }));
    if (formErrors.length > 0) setFormErrors([]);
  };

  const handleSubmit = async () => {
    const errors = validateTrip(data);
    if (errors.length > 0) { setFormErrors(errors); return; }
    setFormErrors([]);
    setSubmitting(true);
    try { await onSubmit(data); } finally { setSubmitting(false); }
  };

  const errorFor = (field: string) => formErrors.find(e => e.field === field) || externalErrors.find(e => e.field === field);
  const errors = formErrors.length > 0 ? formErrors : externalErrors;

  return (
    <Modal onClose={onCancel}>
      <div className="modal trip-modal" role="dialog" aria-modal="true" aria-label={title} data-testid="trip-form">
        <div className="modal-head">
          <div>
            <div className="modal-title">{title}</div>
            <div className="modal-sub">{isEdit ? 'Меню и закупка сохранятся' : 'Дальше соберём меню по дням и закупку'}</div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onCancel} aria-label="Закрыть">✕</button>
        </div>

        <div className="modal-body">
          {errors.length > 0 && (
            <div role="alert" style={{ marginBottom: 12 }}>
              {errors.map((err, idx) => (
                <p key={idx} className="trip-form__error" data-field={err.field} style={{ margin: '0 0 4px', color: 'var(--danger)' }}>
                  {humanizeFieldError(err)}
                </p>
              ))}
            </div>
          )}

          <div className="field">
            <label htmlFor="trip-name">Название</label>
            {/* eslint-disable-next-line jsx-a11y-x/no-autofocus */}
            <input id="trip-name" type="text" autoFocus aria-label="Название" value={data.name}
              onChange={e => patch({ name: e.target.value })} placeholder="Например, Ладога 2026"
              aria-invalid={Boolean(errorFor('name'))} />
          </div>

          <div className="field">
            <label>Режим</label>
            <div className="seg" role="group" aria-label="Режим похода">
              <button type="button" aria-pressed={(data.kind ?? 'HIKE') === 'HIKE'}
                onClick={() => patch({ kind: 'HIKE' })}>Поход</button>
              <button type="button" aria-pressed={data.kind === 'HOME'}
                onClick={() => patch(homeDefaults())}>Дом</button>
            </div>
          </div>

          <div className="field-row">
            <DateField id="trip-start" label="Начало" value={data.startDate} onChange={iso => patch({ startDate: iso })} />
            <DateField id="trip-end" label="Конец" value={data.endDate} onChange={iso => patch({ endDate: iso })} />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="trip-people">Человек</label>
              <input id="trip-people" type="number" min={1} max={30} value={data.defaultPeople}
                onChange={e => patch({ defaultPeople: Number(e.target.value) })} aria-label="Человек" />
            </div>
          </div>

          <div className="hintline">Меню можно собрать вручную или начать с шаблона — блюда потом меняются в любой момент.</div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-soft" onClick={onCancel}>Отмена</button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSubmit()} disabled={submitting}>
            {submitting ? 'Сохраняем…' : submitText}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default TripForm;

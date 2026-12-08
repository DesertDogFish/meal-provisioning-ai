/** ISO/Date-хелперы поля даты (без зависимости от react-datepicker). */
import { formatDateInput } from '../../utils/dateInput';

/** ISO YYYY-MM-DD без timezone-сдвига (локальные части даты, а не toISOString). */
export const toISO = (d: Date | null | undefined): string | undefined => {
  if (!d) return undefined;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Из Date (или строки YYYY-MM-DD) → ISO YYYY-MM-DD без TZ-сдвига. */
export const dateToISO = (dateOrStr: Date | string | number | null): string => {
  if (dateOrStr == null) return '';
  if (typeof dateOrStr === 'string') return dateOrStr.slice(0, 10);
  if (typeof dateOrStr === 'number') return toISO(new Date(dateOrStr)) ?? '';
  return toISO(dateOrStr) ?? '';
};

/** Нормализатор значения для текстового поля — ДД.ММ.ГГГГ (KB-32, п.3). */
export const normalizeForDateInput = (raw: unknown): string =>
  typeof raw === 'string' ? formatDateInput(raw) : '';

/** Только ISO YYYY-MM-DD — для атрибута max нативного text-input (контракт CR-3). */
export const isISODate = (s: unknown): boolean => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

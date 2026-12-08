/** Публичный контракт поля даты (реэкспортируется из `DatePicker.tsx`). */
export interface DatePickerProps {
  value: string | null;
  /** ISO-строка YYYY-MM-DD (или '' при очистке) */
  onChange: (value: string) => void;
  placeholder?: string;
  minDate?: Date;
  maxDate?: Date;
  disabled?: boolean;
  error?: boolean;
  id?: string;
  /**
   * KB-32 (п.3): id элемента-подсказки для `aria-describedby` — например,
   * «сначала укажите дату начала» на заблокированном поле окончания.
   */
  describedBy?: string;
}

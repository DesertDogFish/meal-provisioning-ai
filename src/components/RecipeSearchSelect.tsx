import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import './RecipeSearchSelect.css'; // U42: единый контрол поиска (иконка внутри, один правый элемент)

export interface RecipeSearchOption {
  value: string;
  label: string;
  /** Подпись второй строки (например, тип блюда или состав) */
  hint?: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: RecipeSearchOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  /** FORM-meal-composition-spec §2.1: проброс текущего запроса наружу (для серверного поиска с debounce) */
  onQueryChange?: (query: string) => void;
  /**
   * Fix-5 (п.13): список-оверлей (absolute) больше не «выстреливает» ввёрх/вниз,
   * раздвигая вёрстку. inlineList=true — прежнее поведение «в потоке» для
   * модалок с жёстким overflow (AddMealModal).
   */
  inlineList?: boolean;
}

function listClass(inlineList: boolean): string {
  return inlineList
    ? 'rss-list mt-1 h-44 sm:h-56 overflow-y-auto shadow-xl py-1'
    : 'rss-list absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto shadow-xl py-1';
}

function optionClass(active: boolean): string {
  return 'px-3 py-2 text-sm cursor-pointer ' +
    (active ? 'bg-[color-mix(in_srgb,var(--wave-400)_12%,transparent)]' : '');
}

function displayValueOf(open: boolean, query: string, selected: RecipeSearchOption | undefined): string {
  if (open) return query;
  return selected ? selected.label : query;
}

function reservedText(selected: RecipeSearchOption | undefined, placeholder: string): string {
  return selected ? `Выбрано: ${selected.label}` : placeholder;
}

/** Правый элемент поля: ✕ при выбранном и закрытом списке, иначе шеврон. */
function Trailing({ selected, open, onClear }: { selected: RecipeSearchOption | undefined; open: boolean; onClear: () => void }) {
  if (!selected || open) return <ChevronDown size={15} className={`rss-arrow${open ? ' rotated' : ''}`} aria-hidden />;
  return (
    <button
      type="button"
      aria-label="Сбросить выбор блюда"
      className="rss-clear"
      onClick={(e) => { e.stopPropagation(); onClear(); }}
    >
      <X size={14} />
    </button>
  );
}

function OptionRow({
  opt, idx, activeIdx, value, onEnter, onPick,
}: {
  opt: RecipeSearchOption; idx: number; activeIdx: number; value: string;
  onEnter: () => void; onPick: () => void;
}) {
  return (
    <li
      role="option"
      aria-selected={opt.value === value}
      className={optionClass(idx === activeIdx)}
      style={{ color: opt.value === value ? 'var(--w1)' : 'var(--text)' }}
      onMouseEnter={onEnter}
      onClick={onPick}
    >
      <span className="block truncate font-medium">{opt.label}</span>
      {opt.hint && (
        <span className="block truncate text-xs" style={{ color: 'var(--muted)' }}>{opt.hint}</span>
      )}
    </li>
  );
}

/**
 * UX: поиск по блюдам вместо выпадающего списка на сотню строк.
 * Компактное поле с фильтрацией по подстроке (регистронезависимо, «ё»≈«е»),
 * прокручиваемый ограниченный список результатов, полная клавиатурная навигация:
 *  - ввод с клавиатуры сразу фильтрует;
 *  - ArrowUp/ArrowDown — перемещение по результатам, Enter — выбор;
 *  - Esc — закрыть раскрывающийся список (или очистить поле при пустом списке).
 */
export default function RecipeSearchSelect({
  value,
  onChange,
  options,
  placeholder = 'Начните вводить название блюда…',
  searchPlaceholder,
  emptyText = 'Ничего не найдено',
  ariaLabel,
  autoFocus,
  onQueryChange,
  inlineList = false,
}: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find(o => o.value === value);

  const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return options;
    return options.filter(o => normalize(o.label).includes(q) || normalize(o.hint ?? '').includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
    const el = listRef.current?.children[0] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [query, open]);

  const commit = (opt: RecipeSearchOption | undefined) => {
    if (!opt) return;
    onChange(opt.value);
    setQuery('');
    onQueryChange?.('');
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) { setOpen(true); break; }
        setActiveIdx(i => Math.min(filtered.length - 1, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (!open) { setOpen(true); break; }
        setActiveIdx(i => Math.max(0, i - 1));
        break;
      case 'Home':
        if (open) { e.preventDefault(); setActiveIdx(0); }
        break;
      case 'End':
        if (open) { e.preventDefault(); setActiveIdx(filtered.length - 1); }
        break;
      case 'Enter':
        e.preventDefault();
        if (open && filtered.length > 0) commit(filtered[activeIdx]);
        else if (filtered.length === 1) commit(filtered[0]);
        else setOpen(true);
        break;
      case 'Escape':
        if (open) { e.stopPropagation(); setOpen(false); }
        break;
    }
  };

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  const displayValue = displayValueOf(open, query, selected);

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <div
        className="rss-field"
        onClick={() => { setOpen(true); inputRef.current?.focus(); }}
      >
        <Search size={15} className="rss-icon" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={ariaLabel ?? 'Поиск блюда'}
          autoFocus={autoFocus}
          className="rss-input"
          placeholder={placeholder}
          value={displayValue}
          onChange={e => { setQuery(e.target.value); onQueryChange?.(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <span className="rss-trailing">
          <Trailing selected={selected} open={open} onClear={() => { onChange(''); setQuery(''); }} />
        </span>
      </div>

      {open ? (
        <ul
          ref={listRef}
          role="listbox"
          aria-label={searchPlaceholder ?? 'Блюда'}
          className={listClass(inlineList)}
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          {filtered.length === 0 && (
            <li className="px-3 py-2 text-sm" style={{ color: 'var(--muted)' }}>{emptyText}</li>
          )}
          {filtered.map((opt, idx) => (
            <OptionRow
              key={`${opt.value}:${idx}`}
              opt={opt}
              idx={idx}
              activeIdx={activeIdx}
              value={value}
              onEnter={() => setActiveIdx(idx)}
              onPick={() => commit(opt)}
            />
          ))}
        </ul>
      ) : inlineList ? (
        <div
          aria-hidden
          className="rss-list-reserved mt-1 h-44 sm:h-56 overflow-hidden flex items-center justify-center px-3 text-sm text-center"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--muted)' }}
        >
          {reservedText(selected, placeholder)}
        </div>
      ) : null}
    </div>
  );
}

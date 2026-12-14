import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom'; // navigation-п.7: текст-инструкция → ссылка
import { Search, X, Link2, Link2Off, AlertTriangle } from 'lucide-react';

import { fetchEmisProducts } from '../hooks/useProductApi';
import type { EmisProduct, UnitOfMeasure } from '../types';
import { UNIT_LABELS } from '../types';
import { errorDetail } from '../utils/apiError';

interface EmisLinkPickerProps {
  /** Выбранный код позиции ЕМИСС; '' — продукт не привязан (цену ведёт человек). */
  value: string;
  /** Название позиции текущей привязки (ProductResponse.emisName) — до первого поиска. */
  linkedName?: string | null;
  /**
   * KB-5: единица продукта. С ней сервер возвращает в результатах цену, пересчитанную на нашу
   * единицу ({@code pricePerUnit}), и предупреждение о сомнительной паре ({@code warning}).
   * Пересчёт живёт на сервере: деньги на клиенте не считаются (AGENTS §12).
   */
  unit?: UnitOfMeasure | string;
  /** KB-5: вес одной штуки/упаковки, г — нужен, когда позиция ЕМИСС указана за вес или объём. */
  pieceWeightG?: number | null;
  /** KB-5: текущая цена продукта за ту же единицу — по ней ловим «цена уехала на порядок». */
  currentPrice?: number | null;
  onChange: (code: string, name: string | null) => void;
  disabled?: boolean;
}

function formatPrice(v: number): string {
  return v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPeriod(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
}

/** Строка результата: цена/период/пересчёт и предупреждение по паре. */
function EmisResultItem({ item, unit, onSelect }: { item: EmisProduct; unit: UnitOfMeasure | string | undefined; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Привязать к позиции ${item.name}`}
        className="w-full text-left px-3 py-2.5 transition-colors"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <span className="block text-sm font-medium" style={{ color: 'var(--text)' }}>
          {item.name}
        </span>
        <span className="block text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
          Код {item.code}
          {item.latestPrice != null ? (
            <>
              {' · '}
              <b style={{ color: 'var(--wave-300)' }}>{formatPrice(item.latestPrice)} ₽</b>
              {item.unitLabel ? ` за ${item.unitLabel}` : ''}
              {item.latestPriceDate ? ` · ${formatPeriod(item.latestPriceDate)}` : ''}
            </>
          ) : (
            ' · цен в копии пока нет'
          )}
          {/* KB-5: сколько получится за нашу единицу после привязки. */}
          {item.pricePerUnit != null && (
            <>
              {' · после привязки '}
              <b className="keep-num" style={{ color: 'var(--wave-300)' }}>{formatPrice(item.pricePerUnit)}&nbsp;₽</b>
              {unit ? ` за ${UNIT_LABELS[unit as UnitOfMeasure] ?? unit}` : ''}
            </>
          )}
        </span>
        {item.warning && (
          <span
            className="flex items-start gap-1.5 text-xs mt-1"
            style={{ color: 'var(--amber-300, var(--muted))' }}
            data-testid="emis-link-warning"
          >
            <AlertTriangle size={13} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>{item.warning}</span>
          </span>
        )}
      </button>
    </li>
  );
}

/** Тело выпадающего списка: ошибка → поиск → пусто → результаты. */
function EmisResults({ error, searching, results, unit, onSelect }: {
  error: string | null;
  searching: boolean;
  results: EmisProduct[];
  unit: UnitOfMeasure | string | undefined;
  onSelect: (item: EmisProduct) => void;
}) {
  if (error) return <p className="p-3 text-sm" style={{ color: 'var(--fire)' }}>{error}</p>;
  if (searching) return <p className="p-3 text-sm" style={{ color: 'var(--muted)' }}>Ищем в локальной копии ЕМИСС…</p>;
  if (results.length === 0) {
    return (
      <p className="p-3 text-sm" style={{ color: 'var(--muted)' }}>
        Ничего не найдено. Если позиции нет в справочнике — сначала выполните
        синхронизацию на странице{' '}
        {/* navigation-п.7: текст-инструкция → ссылка */}
        <Link to="/integrations?tab=settings" style={{ color: 'var(--w1)' }} data-testid="link-integrations">«Интеграции»</Link>.
      </p>
    );
  }
  return (
    <ul className="max-h-64 overflow-y-auto" data-testid="emis-results">
      {results.map(item => (
        <EmisResultItem key={item.code} item={item} unit={unit} onSelect={() => onSelect(item)} />
      ))}
    </ul>
  );
}

/** Привязанная позиция: имя/код и кнопка «Отвязать». */
function LinkedEmis({ value, linkedName, disabled, onUnlink }: {
  value: string;
  linkedName?: string | null;
  disabled?: boolean;
  onUnlink: () => void;
}) {
  return (
    <div
      className="flex items-start gap-2 p-3 rounded-lg"
      style={{ background: 'var(--elev)', border: '1px solid var(--border)' }}
    >
      <Link2 size={16} style={{ color: 'var(--wave-300)', marginTop: 2 }} />
      <div className="flex-1">
        <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>
          {linkedName || `позиция ${value}`}
        </p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
          Код ЕМИСС: {value} · цена берётся из локальной копии при синхронизации
        </p>
      </div>
      <button
        type="button"
        onClick={onUnlink}
        disabled={disabled}
        aria-label="Отвязать источник цены"
        className="p-1.5 rounded transition-colors shrink-0"
        style={{ color: 'var(--muted)' }}
        title="Отвязать: цену снова ведёт человек"
      >
        <Link2Off size={16} />
      </button>
    </div>
  );
}

/** Предупреждение - только для позиции, которая сейчас выбрана. */
function pickedWarningOf(picked: { code: string; warning: string | null } | null, value: string): string | null {
  return picked && picked.code === value ? picked.warning : null;
}

/**
 * Выбор источника цены — позиции локального справочника ЕМИСС (V26/V28).
 *
 * <p>Привязка «софт»: на продукт кладётся только код ({@code ingredients.emis_code}),
 * а цена приходит из локальной копии ЕМИСС во время синхронизации. Поиск идёт по нашей
 * БД (GET /admin/emis/products), поэтому работает и когда портал Росстата недоступен.</p>
 *
 * <p>В списке сразу видны цена и период (боль запусков №14–17: «в результате поиска
 * даже цена не высвечивается» — выбирать позицию вслепую невозможно).</p>
 *
 * <p>KB-5: если передан контекст продукта ({@code unit}/{@code pieceWeightG}/{@code currentPrice}),
 * каждая строка результата показывает, сколько получится ЗА НАШУ ЕДИНИЦУ после привязки, и
 * предупреждение, если пара сомнительная. Привязка при этом не блокируется — по решению
 * владельца 29.10.2026 «нужно предупреждение, остальное на откуп админа».</p>
 */
export function EmisLinkPicker({
  value, linkedName, unit, pieceWeightG, currentPrice, onChange, disabled,
}: EmisLinkPickerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EmisProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  /**
   * Предупреждение выбранной позиции вместе с её кодом: список после выбора закрывается,
   * а админ должен видеть, на что согласился, вплоть до сохранения формы.
   */
  const [picked, setPicked] = useState<{ code: string; warning: string | null } | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const search = async (q: string) => {
    const my = ++seq.current;
    setSearching(true);
    try {
      const params: Record<string, string> = { query: q, limit: '20' };
      // KB-5: контекст продукта — сервер вернёт pricePerUnit и warning для каждой позиции.
      if (unit) params.unit = String(unit);
      if (pieceWeightG != null && Number.isFinite(pieceWeightG) && pieceWeightG > 0) {
        params.pieceWeightG = String(pieceWeightG);
      }
      if (currentPrice != null && Number.isFinite(currentPrice) && currentPrice > 0) {
        params.price = String(currentPrice);
      }
      const data = await fetchEmisProducts<EmisProduct>(params);
      if (my !== seq.current) return; // ответ устарел — уже идёт более новый поиск
      setResults(data);
      setError(null);
    } catch (e) {
      if (my !== seq.current) return;
      setResults([]);
      setError(errorDetail(e) ?? 'Справочник ЕМИСС недоступен');
    } finally {
      if (my === seq.current) setSearching(false);
    }
  };

  // Отменяемый debounce: каждый символ не должен порождать запрос.
  useEffect(() => {
    if (!open) return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(query.trim()), 300);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query, open, unit, pieceWeightG, currentPrice]);

  const select = (product: EmisProduct) => {
    onChange(product.code, product.name);
    setPicked({ code: product.code, warning: product.warning ?? null });
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const unlink = () => {
    onChange('', null);
    setPicked(null);
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const pickedWarning = pickedWarningOf(picked, value);

  return (
    <div>
      <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
        Источник цены (ЕМИСС)
      </label>

      {value ? (
        <LinkedEmis value={value} linkedName={linkedName} disabled={disabled} onUnlink={unlink} />
      ) : (
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
          <input
            type="text"
            value={query}
            disabled={disabled}
            onChange={e => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            // k274: на 390px прежняя фраза «Найдите позицию ЕМИСС: …» не влезала
            // в поле и обрывалась посреди слова — оставляем только образец
            // запроса. Название поля для скринридера сохранено в aria-label
            // (на него опираются тесты и ролевые запросы).
            placeholder="«гречневая», «молоко»…"
            aria-label="Поиск позиции ЕМИСС"
            className="w-full pl-9 pr-8 py-2.5 rounded-lg outline-none"
            style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
          />
          {open && (query || results.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setResults([]);
              }}
              aria-label="Закрыть поиск позиции ЕМИСС"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded"
              style={{ color: 'var(--muted)' }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {open && !value && (
        <div
          className="mt-2 rounded-lg overflow-hidden"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        >
          <EmisResults
            error={error}
            searching={searching}
            results={results}
            unit={unit}
            onSelect={select}
          />
        </div>
      )}

      {pickedWarning && (
        <p
          className="text-xs mt-1 flex items-start gap-1.5"
          style={{ color: 'var(--amber-300, var(--muted))' }}
          data-testid="emis-link-warning-picked"
        >
          <AlertTriangle size={13} style={{ marginTop: 1, flexShrink: 0 }} />
          <span>{pickedWarning}</span>
        </p>
      )}

      {!value && !open && (
        <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
          Не привязан — цену ведёте вы. Привязка включает автоматическую цену из ЕМИСС.
        </p>
      )}
      {value && (
        <p className="text-xs mt-1" style={{ color: 'var(--amber-300, var(--muted))' }}>
          Синхронизация перезапишет цену этого продукта данными ЕМИСС, в том числе
          введённую вручную.
        </p>
      )}
    </div>
  );
}

export default EmisLinkPicker;

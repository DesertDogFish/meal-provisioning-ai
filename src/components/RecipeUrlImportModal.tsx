import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Link2, X } from 'lucide-react';

import { importRecipeFromUrl } from '../hooks/useRecipesApi';
import { errorDetail } from '../utils/apiError';

import { Button } from './Button';
import { RecipeThumbnail } from './RecipeThumbnail';

export interface ImportMatchedLine { line: string; ingredientId?: string | number; ingredientName?: string; unit?: string; amount?: number | null; vague?: boolean }
export interface ImportUnresolvedLine { line: string; reason: string }
export interface RecipeDraftReport {
  status: 'queued' | 'duplicate' | 'failed';
  stagingId?: number | null;
  importStatus?: string | null;
  url?: string;
  name?: string | null;
  imageUrl?: string | null;
  sourceUrl?: string | null;
  sourceName?: string | null;
  steps?: string | null;
  matched: ImportMatchedLine[];
  unresolved: ImportUnresolvedLine[];
  warnings: string[];
}

function ImportStatus({ status }: { status: RecipeDraftReport['status'] }) {
  const text = status === 'duplicate' ? 'Этот URL уже импортирован' : status === 'failed' ? 'Импорт не удался' : 'Черновик создан в тамбуре';
  return (
    <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: status === 'failed' ? 'var(--danger)' : 'var(--text)' }}>
      {status === 'failed' ? <AlertTriangle size={16} aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}
      {text}
    </div>
  );
}

function ImportWarnings({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="text-xs" style={{ color: 'var(--amber-500)' }} data-testid="recipe-import-warnings">
      Предупреждения:
      <ul className="mt-1 space-y-0.5">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
    </div>
  );
}

function MatchedRow({ m }: { m: ImportMatchedLine }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-sm" style={{ color: 'var(--text-2)' }}>
      <span>{m.ingredientName || m.line}{m.vague ? ' · нечётко' : ''}</span>
      <span className="keep-num shrink-0">{m.amount != null ? `${m.amount} ` : ''}{m.unit || ''}</span>
    </div>
  );
}

function ImportMatched({ matched }: { matched: ImportMatchedLine[] }) {
  return (
    <div>
      <div className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>Сопоставлено: {matched.length}</div>
      {matched.length > 0 ? (
        <div className="max-h-48 overflow-y-auto" data-testid="recipe-import-matched">
          {matched.map((m, i) => <MatchedRow key={i} m={m} />)}
        </div>
      ) : <p className="text-sm" style={{ color: 'var(--muted)' }}>Ничего не сопоставлено</p>}
    </div>
  );
}

function ImportUnresolved({ unresolved }: { unresolved: ImportUnresolvedLine[] }) {
  return (
    <div>
      <div className="text-sm font-semibold mb-1" style={{ color: 'var(--danger)' }}>Не разобрано: {unresolved.length}</div>
      {unresolved.length > 0 ? (
        <div className="max-h-40 overflow-y-auto text-xs" style={{ color: 'var(--muted)' }} data-testid="recipe-import-unresolved">
          {unresolved.map((u, i) => <div key={i} className="py-0.5">{u.line} — {u.reason}</div>)}
        </div>
      ) : null}
    </div>
  );
}

function ImportReport({ report, onClose, onAgain }: { report: RecipeDraftReport; onClose: () => void; onAgain: () => void }) {
  return (
    <div className="space-y-4" data-testid="recipe-import-report">
      <ImportStatus status={report.status} />
      {report.name ? <p className="text-sm" style={{ color: 'var(--text)' }} data-testid="recipe-import-name">{report.name}</p> : null}
      {/* k694: картинка источника приезжает в отчёте imageUrl — показываем её до approve. */}
      {report.imageUrl ? (
        <div data-testid="recipe-import-image">
          <RecipeThumbnail imageUrl={report.imageUrl} name={report.name ?? 'Блюдо'} size={72} />
        </div>
      ) : null}
      {report.status === 'duplicate' ? (
        <p className="text-sm" style={{ color: 'var(--muted)' }}>Черновик уже лежит в тамбуре — откройте его там для approve.</p>
      ) : null}
      <ImportWarnings warnings={report.warnings} />
      <ImportMatched matched={report.matched} />
      <ImportUnresolved unresolved={report.unresolved} />
      {report.sourceUrl ? (
        <a href={report.sourceUrl} target="_blank" rel="noreferrer" className="text-sm underline" style={{ color: 'var(--w1)' }} data-testid="recipe-import-source">Источник</a>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Закрыть</Button>
        <Button variant="soft" onClick={onAgain} data-testid="recipe-import-again">Импортировать ещё</Button>
      </div>
    </div>
  );
}

/** k694: импорт одного блюда по URL — черновик в тамбуре + отчёт сопоставления. */
export default function RecipeUrlImportModal({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<RecipeDraftReport | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = url.trim();
    if (!/^https?:\/\/\S+$/i.test(value)) { setError('Нужен http(s)-адрес страницы с рецептом'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await importRecipeFromUrl<RecipeDraftReport>(value);
      setReport(result);
    } catch (err) {
      setError(errorDetail(err) ?? 'Не удалось импортировать рецепт');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-sheet rounded-2xl shadow-xl w-full max-w-2xl p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }} role="dialog" aria-modal="true" aria-label="Импорт блюда по ссылке" data-testid="recipe-import-modal">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}><Link2 size={18} aria-hidden /> Импорт по ссылке</h2>
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>Страница с schema.org/Recipe → черновик в тамбуре. В каталог не публикуется без approve.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Закрыть"><X size={18} /></Button>
      </div>

      {!report ? (
        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <label className="block text-sm" style={{ color: 'var(--muted)' }} htmlFor="recipe-import-url">Ссылка на рецепт</label>
          <input
            id="recipe-import-url"
            aria-label="Ссылка на рецепт"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/recipe"
            className="w-full px-3 py-2.5 rounded-lg outline-none"
            style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
            data-testid="recipe-import-url"
          />
          {error ? <p className="text-sm" style={{ color: 'var(--danger)' }} role="alert" data-testid="recipe-import-error">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={onClose}>Отмена</Button>
            <Button variant="primary" type="submit" disabled={busy} data-testid="recipe-import-submit">{busy ? 'Импортируем…' : 'Импортировать'}</Button>
          </div>
        </form>
      ) : (
        <ImportReport
          report={report}
          onClose={onClose}
          onAgain={() => { setReport(null); setUrl(''); }}
        />
      )}
    </div>
  );
}

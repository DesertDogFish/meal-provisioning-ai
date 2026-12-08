import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Upload } from 'lucide-react';

import { api } from '../api/client';
import type { ProductImportServiceReport } from '../api/mockProductImportTypes';
import { errorDetail } from '../utils/apiError';

import { Button } from './Button';

/** Лимит backend: spring.servlet.multipart.max-file-size / ProductImportService. */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

const TEMPLATE_PATH = '/admin/products/import-template';

/** k708: вкладка «Импорт продуктов» — шаблон, CSV drag&drop, отчёт backend. */
export function ProductImportTab() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<ProductImportServiceReport | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pickFile = (next: File | null) => {
    setError('');
    setReport(null);
    if (!next) { setFile(null); return; }
    if (!/\.csv$/i.test(next.name)) { setFile(null); setError('Поддерживается только CSV (шаблон — .csv)'); return; }
    if (next.size > IMPORT_MAX_BYTES) {
      setFile(null);
      setError(`Файл больше 5 МБ (${(next.size / 1024 / 1024).toFixed(1)} МБ) — разделите его на части`);
      return;
    }
    setFile(next);
  };

  const downloadTemplate = async () => {
    setDownloading(true);
    setError('');
    try {
      const blob = await api.getBlob(TEMPLATE_PATH);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'products-import-template.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errorDetail(err) ?? 'Не удалось скачать шаблон');
    } finally {
      setDownloading(false);
    }
  };

  const doImport = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.postFile<ProductImportServiceReport>('/admin/products/import', file);
      setReport(result);
    } catch (err) {
      setError(errorDetail(err) ?? 'Импорт не удался — файл можно отправить ещё раз');
    } finally {
      setBusy(false);
    }
  };

  const summary = report
    ? `строк ${report.totalRows} · создано ${report.created} · обновлено ${report.updated} · пропущено ${report.skipped}`
    : '';

  return (
    <div className="space-y-4" data-testid="product-import-tab">
      <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <h3 className="font-semibold mb-1" style={{ color: 'var(--text)' }}>Импорт товаров файлом</h3>
        <p className="text-sm mb-3" style={{ color: 'var(--muted)' }}>
          CSV до 5 МБ, разделитель `;`. Колонки: name;category;unit;price;pieceWeightG;emis_code.
          Валидные строки применяются, ошибочные — попадают в отчёт.
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <Button variant="soft" size="sm" onClick={() => void downloadTemplate()} disabled={downloading} data-testid="import-template-download">
            <Download size={15} aria-hidden /> {downloading ? 'Скачиваем…' : 'Скачать шаблон'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => inputRef.current?.click()} disabled={busy} data-testid="import-choose">
            <Upload size={15} aria-hidden /> Выбрать файл
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Файл импорта CSV"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            data-testid="import-file-input"
          />
          {file ? <span className="text-sm" style={{ color: 'var(--muted)' }} data-testid="import-filename">{file.name}</span> : null}
        </div>

        <div
          className="mt-3 rounded-lg px-4 py-6 text-center text-sm"
          style={{
            border: `1px dashed ${dragOver ? 'var(--w1)' : 'var(--line-strong)'}`,
            background: dragOver ? 'color-mix(in srgb, var(--w1) 8%, transparent)' : 'var(--elev)',
            color: 'var(--muted)',
          }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0] ?? null); }}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}
          data-testid="import-dropzone"
        >
          Перетащите CSV сюда или выберите файл — до 5 МБ
        </div>

        {file ? (
          <div className="mt-3 flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => void doImport()} disabled={busy} data-testid="import-submit">
              {busy ? 'Импортируем…' : 'Импортировать'}
            </Button>
            {busy ? <span className="text-xs" style={{ color: 'var(--muted)' }} role="status">Файл отправляется, можно продолжать работу</span> : null}
          </div>
        ) : null}

        {error ? (
          <div className="mt-3 flex items-start gap-2 text-sm" style={{ color: 'var(--danger)' }} role="alert" data-testid="import-error">
            <AlertTriangle size={15} aria-hidden /> {error}
          </div>
        ) : null}
      </div>

      {report ? (
        <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }} data-testid="import-report">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text)' }}>
            <CheckCircle2 size={16} aria-hidden /> Импорт завершён
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }} data-testid="import-summary">{summary}</p>

          {report.warnings.length > 0 ? (
            <div className="mt-3 text-xs" style={{ color: 'var(--amber-500)' }} data-testid="import-warnings">
              Предупреждения: {report.warnings.length}
              <ul className="mt-1 space-y-0.5">
                {report.warnings.slice(0, 50).map((w) => (
                  <li key={`w-${w.row}-${w.field}`}>строка {w.row}: {w.field} — {w.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {report.errors.length > 0 ? (
            <div className="mt-3 text-xs" style={{ color: 'var(--danger)' }} data-testid="import-errors">
              Ошибки строк: {report.errors.length}
              <table className="mt-1 w-full" style={{ borderCollapse: 'collapse' }}>
                <thead><tr><th className="text-left pr-3">Строка</th><th className="text-left pr-3">Поле</th><th className="text-left">Причина</th></tr></thead>
                <tbody>
                  {report.errors.slice(0, 100).map((e) => (
                    <tr key={`e-${e.row}-${e.field}`}>
                      <td className="pr-3 keep-num">{e.row}</td>
                      <td className="pr-3">{e.field}</td>
                      <td>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default ProductImportTab;

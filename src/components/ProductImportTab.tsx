import { useState } from 'react';
import { Upload, AlertTriangle, CheckCircle2 } from 'lucide-react';

import { api } from '../api/client';
import { parseCsv } from '../utils/csv';
import { IMPORT_COLUMNS, validateImport, type ValidationResult } from '../utils/productImport';

import { Button } from './Button';
import { useToast } from './ToastProvider';

/**
 * Задача product-nomenclature, подзадача 9.
 *
 * Массовое заведение номенклатуры: выбрать CSV → увидеть ПРЕДПРОСМОТР
 * (что создастся, что отклонится и почему) → импортировать.
 *
 * Почему предпросмотр обязателен: файл на 400 строк нельзя проверять «на глаз»
 * после заливки. Пользователь должен увидеть ошибки до того, как они попадут в
 * справочник, и видеть НОМЕРА СТРОК, чтобы исправить файл.
 */
interface ImportOutcome {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  rows: Array<{ lineNumber: number; name: string; status: string; message: string }>;
}

export function ProductImportTab() {
  const { showError, showSuccess } = useToast();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ValidationResult | null>(null);
  const [csvText, setCsvText] = useState('');
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | null) => {
    setOutcome(null);
    setPreview(null);
    if (!file) return;
    try {
      const text = await file.text();
      setFileName(file.name);
      setCsvText(text);
      const parsed = parseCsv(text);
      setPreview(validateImport(parsed));
    } catch (err: unknown) {
      setFileName('');
      showError(err instanceof Error ? err.message : 'Не удалось прочитать файл');
    }
  };

  const doImport = async () => {
    if (!preview || preview.valid.length === 0) return;
    setBusy(true);
    try {
      const result = await api.post<ImportOutcome>('/admin/ingredients/import', {
        updateExisting: false,
        rows: preview.valid.map((r) => ({
          name: r.name,
          unit: r.unit,
          category: r.category,
          kcalPer100g: r.kcalPer100g,
          pieceWeightG: r.pieceWeightG,
          packSize: r.packSize,
        })),
      });
      setOutcome(result);
      showSuccess(`Импорт: создано ${result.created}, пропущено ${result.skipped}`);
      setCsvText('');
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Импорт не удался');
    } finally {
      setBusy(false);
    }
  };

  const sample = () => {
    const text = IMPORT_COLUMNS.join(',') + '\n'
      + 'Морковь,KG,Овощи и зелень,35,,\n'
      + 'Куриная грудка,KG,Птица,113,,\n'
      + 'Яйцо куриное,PCS,Яйца,155,55,\n'
      + 'Молоко,L,Молочное,60,,1\n';
    setPreview(validateImport(parseCsv(text)));
    setFileName('пример.csv');
  };

  return (
    <div className="space-y-4" data-testid="product-import-tab">
      <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <h3 className="font-semibold mb-1" style={{ color: 'var(--text)' }}>Импорт из CSV</h3>
        <p className="text-sm mb-3" style={{ color: 'var(--muted)' }}>
          Колонки: {IMPORT_COLUMNS.join(', ')}. Для единиц PCS и PACK обязателен вес штуки.
        </p>

        <div className="flex flex-wrap gap-2 items-center">
          <label
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer text-sm"
            style={{ background: 'var(--elev)', color: 'var(--text)', border: '1px solid var(--border)' }}
          >
            <Upload size={16} />
            Выбрать файл
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
              data-testid="import-file-input"
            />
          </label>
          <Button variant="ghost" size="sm" onClick={sample} data-testid="import-sample">
            Показать пример
          </Button>
          {fileName ? (
            <span className="text-sm" style={{ color: 'var(--muted)' }} data-testid="import-filename">{fileName}</span>
          ) : null}
        </div>
      </div>

      {preview ? (
        <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <span className="flex items-center gap-1 text-sm" style={{ color: 'var(--text)' }} data-testid="import-valid-count">
              <CheckCircle2 size={15} /> готово к импорту: {preview.valid.length}
            </span>
            {preview.errors.length > 0 ? (
              <span className="flex items-center gap-1 text-sm" style={{ color: 'var(--danger)' }} data-testid="import-error-count">
                <AlertTriangle size={15} /> с ошибками: {preview.errors.length}
              </span>
            ) : null}
          </div>

          {preview.errors.length > 0 ? (
            <div className="mb-3 max-h-48 overflow-y-auto" data-testid="import-errors">
              {preview.errors.slice(0, 50).map((e, i) => (
                <div key={i} className="text-xs py-1" style={{ color: 'var(--danger)' }}>
                  строка {e.lineNumber}: {e.field} — {e.message}
                  {e.value ? ` («${e.value}»)` : ''}
                </div>
              ))}
            </div>
          ) : null}

          <div className="max-h-64 overflow-y-auto text-sm" data-testid="import-preview-list">
            {preview.valid.slice(0, 100).map((r) => (
              <div key={r.lineNumber} className="flex justify-between py-1" style={{ color: 'var(--text-2)' }}>
                <span>{r.name}</span>
                <span className="keep-num">{r.unit}{r.pieceWeightG ? ` · ${r.pieceWeightG} г` : ''}</span>
              </div>
            ))}
          </div>

          <div className="pt-3">
            <Button
              variant="primary"
              onClick={doImport}
              disabled={busy || preview.valid.length === 0}
              data-testid="import-submit"
            >
              {busy ? 'Импорт…' : `Импортировать ${preview.valid.length}`}
            </Button>
          </div>
        </div>
      ) : null}

      {outcome ? (
        <div className="rounded-xl p-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }} data-testid="import-outcome">
          <div className="text-sm" style={{ color: 'var(--text)' }}>
            Создано: {outcome.created} · пропущено: {outcome.skipped} · ошибок: {outcome.failed}
          </div>
          {outcome.rows.filter((r) => r.status !== 'created').length > 0 ? (
            <div className="mt-2 max-h-40 overflow-y-auto">
              {outcome.rows.filter((r) => r.status !== 'created').map((r) => (
                <div key={r.lineNumber} className="text-xs py-0.5" style={{ color: 'var(--muted)' }}>
                  строка {r.lineNumber} ({r.name}): {r.message}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <input type="hidden" value={csvText} readOnly />
    </div>
  );
}

export default ProductImportTab;

import { useRef, useState } from 'react';

import { api } from '../../api/client';
import type { ProductImportServiceReport } from '../../api/mockProductImportTypes';
import { errorDetail } from '../../utils/apiError';
import { formatFileSize } from '../../utils/fileSize';
import { pluralize } from '../../utils/pluralize';
import { downloadTemplateXlsx, importFileKind, IMPORT_ACCEPT, toImportCsv } from '../../utils/productImportFile';
import CatalogImportTab from '../CatalogImportTab';
import { Button } from '../Button';
import { useToast } from '../ToastProvider';

/** k1191: импорт каталога — вкладка «Импорт каталога» шаблона. */

/** Контракт шаблона (k1657): единственный источник — ProductImportService.TEMPLATE_FILENAME. */
const TEMPLATE_FILENAME = 'products-import-template.csv';
const TEMPLATE_XLSX_FILENAME = 'products-import-template.xlsx';
const TEMPLATE_COLUMNS = 'name · category · unit · price · pieceWeightG · emis_code';
/** Лимит бэкенда: файл > 5 МБ → 413. Проверяем до отправки, чтобы не гонять мегабайты зря. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Сколько ошибок показываем строками — остальное сворачивается в «и ещё N». */
const MAX_SHOWN_ISSUES = 50;

const ROW_WORDS: [string, string, string] = ['строка', 'строки', 'строк'];
const ERROR_WORDS: [string, string, string] = ['ошибка', 'ошибки', 'ошибок'];
const WARN_WORDS: [string, string, string] = ['предупреждение', 'предупреждения', 'предупреждений'];

/** Блок «Импорт товаров файлом»: скачать шаблон → выбрать CSV/XLSX или перетащить → импортировать → отчёт. */
export function ProductImportSection() {
  const { showError, showSuccess, showInfo } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [statusError, setStatusError] = useState(false);
  const [report, setReport] = useState<ProductImportServiceReport | null>(null);
  /** k1828: файл над drop-зоной — подсветка, при уходе/дропе откатывается. */
  const [dragging, setDragging] = useState(false);

  const downloadTemplate = async () => {
    try {
      const blob = await api.getBlob('/admin/products/import-template');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = TEMPLATE_FILENAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      showSuccess('Шаблон скачан');
    } catch (err) {
      console.error('Failed to download import template:', err);
      showError(errorDetail(err) ?? 'Не удалось скачать шаблон');
    }
  };

  /** XLSX-шаблон: тот же CSV-шаблон бэкенда, только в Excel (колонки не дублируются). */
  const downloadXlsxTemplate = async () => {
    try {
      const blob = await api.getBlob('/admin/products/import-template');
      await downloadTemplateXlsx(await blob.text(), TEMPLATE_XLSX_FILENAME);
      showSuccess('Шаблон XLSX скачан');
    } catch (err) {
      console.error('Failed to download XLSX import template:', err);
      showError(errorDetail(err) ?? 'Не удалось скачать шаблон XLSX');
    }
  };

  /** Общий вход выбора и drag&drop: формат и размер проверяются ДО отправки. */
  const handlePicked = (next: File | null) => {
    setFile(next);
    setStatus('');
    setStatusError(false);
    setReport(null);
    if (!next) return;
    if (!importFileKind(next.name)) {
      setStatus('Нужен файл CSV или XLSX — шаблон скачивается кнопкой выше');
      setStatusError(true);
    } else if (next.size > MAX_FILE_BYTES) {
      setStatus(`Файл больше 5 МБ (${formatFileSize(next.size)}) — разделите его на части`);
      setStatusError(true);
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => handlePicked(e.target.files?.[0] ?? null);

  /** k1828: drop-зона. Подсветка включается над файлом и ОТКАТЫВАЕТСЯ при уходе или дропе. */
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragging) setDragging(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handlePicked(e.dataTransfer?.files?.[0] ?? null);
  };

  const runImport = async () => {
    if (!file) {
      setStatus('Сначала выберите файл');
      setStatusError(true);
      return;
    }
    if (statusError) return;
    setBusy(true);
    setStatus('');
    setStatusError(false);
    setReport(null);
    try {
      // XLSX → CSV: серверный контракт один (CsvParser + маркер версии), бэкенд не знает про Excel.
      let csv: File;
      try {
        csv = await toImportCsv(file);
      } catch (err) {
        console.error('Failed to parse import file:', err);
        const msg = 'Не удалось прочитать файл — нужен CSV или XLSX из шаблона';
        setStatus(msg);
        setStatusError(true);
        showError(msg);
        return;
      }
      if (csv.size > MAX_FILE_BYTES) {
        setStatus(`Файл больше 5 МБ после разбора (${formatFileSize(csv.size)}) — разделите его на части`);
        setStatusError(true);
        return;
      }
      const result = await api.postFile<ProductImportServiceReport>('/admin/products/import', csv);
      setReport(result);
      const rows = pluralize(result.totalRows, ROW_WORDS);
      // Числа как в моках макета («1 842»), не «1842».
      const total = result.totalRows.toLocaleString('ru-RU');
      const created = result.created.toLocaleString('ru-RU');
      const updated = result.updated.toLocaleString('ru-RU');
      const errCount = result.errors.length.toLocaleString('ru-RU');
      setStatus(`Импорт: ${total} ${rows}, создано ${created}, обновлено ${updated}, ошибок ${errCount}`);
      setStatusError(result.errors.length > 0);
      // Частичный успех — не сбой запроса: ошибки в строках показываем нейтрально,
      // красной остаётся только строка статуса и список ниже.
      if (result.errors.length > 0) showInfo(`Импорт: ${total} ${rows}, ${errCount} ${pluralize(result.errors.length, ERROR_WORDS)}`);
      else showSuccess(`Импорт: ${total} ${rows}, ошибок 0`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      console.error('Failed to import products:', err);
      const msg = errorDetail(err) ?? 'Не удалось импортировать файл';
      setStatus(msg);
      setStatusError(true);
      showError(msg);
    } finally {
      setBusy(false);
    }
  };

  const issues = report ? report.errors : [];
  const warnings = report ? report.warnings : [];

  return (
    <section
      className="rounded-xl p-4 mb-4"
      style={{
        background: dragging ? 'color-mix(in srgb, var(--accent) 8%, var(--surface))' : 'var(--surface)',
        border: dragging ? '1px dashed var(--accent)' : '1px solid var(--border)',
      }}
      data-testid="product-import-section"
      data-dragover={dragging ? 'true' : 'false'}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <h3 className="font-semibold mb-1">Импорт товаров файлом</h3>
      <p className="text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
        Колонки шаблона: {TEMPLATE_COLUMNS}. Перетащите CSV/XLSX в эту зону или выберите файл.
        Этот же шаблон — формат для автоматической загрузки.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Button variant="soft" onClick={() => void downloadTemplate()} data-testid="product-import-template">
          Скачать шаблон CSV
        </Button>
        <Button variant="soft" onClick={() => void downloadXlsxTemplate()} data-testid="product-import-template-xlsx">
          Скачать шаблон XLSX
        </Button>
        <input
          type="file"
          ref={inputRef}
          accept={IMPORT_ACCEPT}
          hidden
          aria-label="Файл товаров для импорта (CSV или XLSX)"
          onChange={onFileChange}
          data-testid="product-import-file"
        />
        <Button variant="ghost" onClick={() => inputRef.current?.click()} data-testid="product-import-pick">
          Выбрать файл
        </Button>
        <Button
          variant="primary"
          disabled={busy || !file}
          onClick={() => void runImport()}
          data-testid="product-import-run"
        >
          {busy ? 'Импортируем…' : 'Импортировать'}
        </Button>
        {file && (
          <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
            {file.name} · {formatFileSize(file.size)}
          </span>
        )}
      </div>

      {(status || busy) && (
        <div
          className={`text-sm${statusError ? ' text-red-600' : ''}`}
          style={statusError ? undefined : { color: 'var(--text-muted)' }}
          data-testid="product-import-status"
        >
          {busy && !status ? 'Файл отправляется…' : status}
        </div>
      )}

      {report && (
        <div className="mt-3" data-testid="product-import-report">
          <RunOutcome report={report} />
          {issues.length > 0 && (
            <IssueList title="Ошибки" words={ERROR_WORDS} items={issues} testId="product-import-errors" />
          )}
          {warnings.length > 0 && (
            <IssueList title="Предупреждения" words={WARN_WORDS} items={warnings} testId="product-import-warnings" />
          )}
        </div>
      )}
    </section>
  );
}

/** Сводка импорта — числа, которые сверяет пользователь (строк / новых / обновлено / пропущено). */
function RunOutcome({ report }: { report: ProductImportServiceReport }) {
  return (
    <div className="flex flex-wrap gap-4 text-sm mb-2">
      <span>Всего: <b>{report.totalRows.toLocaleString('ru-RU')}</b></span>
      <span>Новых: <b>{report.created.toLocaleString('ru-RU')}</b></span>
      <span>Обновлено: <b>{report.updated.toLocaleString('ru-RU')}</b></span>
      <span>Пропущено: <b>{report.skipped.toLocaleString('ru-RU')}</b></span>
    </div>
  );
}

/** Построчные проблемы: номер строки в файле (1 — заголовок), колонка и причина. */
function IssueList({
  title,
  words,
  items,
  testId,
}: {
  title: string;
  words: [string, string, string];
  items: ProductImportServiceReport['errors'];
  testId: string;
}) {
  const shown = items.slice(0, MAX_SHOWN_ISSUES);
  const rest = items.length - shown.length;
  return (
    <div className="mt-2" data-testid={testId}>
      <div className="text-sm font-medium mb-1">
        {title}: {items.length} {pluralize(items.length, words)}
      </div>
      <ul className="text-sm" style={{ color: 'var(--text-muted)' }}>
        {shown.map((e, i) => (
          <li key={`${e.row}-${e.field}-${i}`}>
            строка {e.row}, {e.field}: {e.message}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
          и ещё {rest} {pluralize(rest, words)}
        </div>
      )}
    </div>
  );
}

export default function CatalogImportPanel() {
  return (
    <>
      <ProductImportSection />
      <CatalogImportTab />
    </>
  );
}

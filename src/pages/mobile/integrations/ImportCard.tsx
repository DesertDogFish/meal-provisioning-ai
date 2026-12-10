import { useRef, useState } from 'react';

import { api } from '../../../api/client';
import type { ProductImportServiceReport } from '../../../api/mockProductImportTypes';
import { useToast } from '../../../components/ToastProvider';
import { errorDetail } from '../../../utils/apiError';
import { pluralize } from '../../../utils/pluralize';

/** Колонки реального шаблона (`ProductImportService.TEMPLATE_HEADER`, без маркера версии). */
const TEMPLATE_COLUMNS = 'name, category, unit, price, pieceWeightG, emis_code';

const ROW_WORDS: [string, string, string] = ['строка', 'строки', 'строк'];
const ERROR_WORDS: [string, string, string] = ['ошибка', 'ошибки', 'ошибок'];

/** Имя файла шаблона: бэкенд отдаёт `products-import-template.csv` (см. контроллер). */
const TEMPLATE_FILENAME = 'products-import-template.csv';

/**
 * Подэкран «Импорт» — разметка макета `m-integrations.html` (ветка `CUR === "import"`):
 * `.card-label` «Импорт каталога» (margin-top 0) + одна `.card` с двумя строками-«стеками»:
 *   «Шаблон»  — колонки, кнопка «Скачать шаблон CSV», подсказка;
 *   «Файл»    — подпись, «Выбрать файл», «Импортировать».
 *
 * Поведение макета: `#tpl` скачивает CSV (`proviant-catalog-template.csv` + тост
 * «Шаблон скачан»), `#pick` открывает выбор файла, `#go` показывает итог
 * «Импорт: 1 842 строки, 12 ошибок».
 *
 * Реальные контракты (k1239, проверено):
 *   GET  /admin/products/import-template → CSV (UTF-8 BOM, «;»), шапка
 *        `#PROVIANT_IMPORT;1` + name/category/unit/price/pieceWeightG/emis_code;
 *   POST /admin/products/import (multipart) → {totalRows, created, updated, skipped, errors[], warnings[]}.
 *
 * Отличия от макета (зафиксированы в задаче §6): колонки и «только CSV» — по факту бэка;
 * итог в макете только тостом — здесь ещё строка статуса (как `#emis-status` в блоке
 * «Выгрузка ЕМИСС»), чтобы числа не исчезали вместе с тостом.
 */
export default function ImportCard() {
  const { showError, showInfo, showSuccess } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [statusError, setStatusError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const chip = file ? `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} КБ` : '';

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

  const pickFile = () => inputRef.current?.click();

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0] ?? null;
    setFile(next);
    setStatus('');
    setStatusError(false);
  };

  const runImport = async () => {
    if (!file) {
      setStatus('Сначала выберите файл');
      setStatusError(true);
      return;
    }
    setBusy(true);
    setStatus('');
    setStatusError(false);
    try {
      const report = await api.postFile<ProductImportServiceReport>('/admin/products/import', file);
      const rows = pluralize(report.totalRows, ROW_WORDS);
      const errors = pluralize(report.errors.length, ERROR_WORDS);
      // Числа — как в макете («1 842»), не «1842».
      const total = report.totalRows.toLocaleString('ru-RU');
      const created = report.created.toLocaleString('ru-RU');
      const updated = report.updated.toLocaleString('ru-RU');
      const errorCount = report.errors.length.toLocaleString('ru-RU');
      setStatus(`Импорт: ${total} ${rows}, создано ${created}, обновлено ${updated}, ошибок ${errorCount}`);
      setStatusError(report.errors.length > 0);
      // Макет показывает итог тостом; при ошибках в строках — нейтральный тост,
      // красной остаётся строка статуса (частичный успех — не сбой запроса).
      if (report.errors.length > 0) showInfo(`Импорт: ${total} ${rows}, ${errorCount} ${errors}`);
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

  return (
    <>
      <div className="card-label card-label--flush">Импорт каталога</div>
      <div className="card" data-testid="integration-import">
        <div className="row row--stack row--stack-10">
          <div className="row-name">
            Шаблон
            <div className="row-meta">{TEMPLATE_COLUMNS}</div>
          </div>
          <button type="button" className="btn btn-soft" id="tpl" onClick={() => void downloadTemplate()}>
            Скачать шаблон CSV
          </button>
          <div className="row-meta">Этот же шаблон — формат для автоматической загрузки.</div>
        </div>

        <div className="row row--stack row--stack-10">
          <div className="row-name">
            Файл
            <div className="row-meta">CSV</div>
          </div>
          <input type="file" ref={inputRef} accept=".csv,text/csv" hidden onChange={onFileChange} />
          <button type="button" className="btn btn-ghost" id="pick" onClick={pickFile}>
            Выбрать файл
          </button>
          <button type="button" className="btn btn-primary" id="go" disabled={busy} onClick={() => void runImport()}>
            Импортировать
          </button>
          <div className="row-meta" hidden={!chip}>{chip}</div>
          <div className={`row-meta${statusError ? ' is-error' : ''}`} hidden={!status}>{status}</div>
        </div>
      </div>
    </>
  );
}

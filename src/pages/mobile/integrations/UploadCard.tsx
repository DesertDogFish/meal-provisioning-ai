export interface UploadCardProps {
  selectedFile: File | null;
  fileError: string | null;
  uploading: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpload: () => void;
}

/**
 * Блок «Выгрузка ЕМИСС» — разметка макета: колонка `.row` (title + meta),
 * скрытый `input[type=file]`, ряд кнопок, чип файла и строка статуса.
 *
 * Состояния по макету `runEmis()`: ошибка (danger), «Прогружаем…», «Готово: …».
 * «Готово: N позиций» бэк синхронно не отдаёт (только `logId`, итог — в журнале
 * синков), поэтому после приёма файла показываем тост, а не строку с числами.
 */
export default function UploadCard({ selectedFile, fileError, uploading, fileInputRef, onFileChange, onUpload }: UploadCardProps) {
  const chip = selectedFile
    ? `${selectedFile.name} · ${Math.max(1, Math.round(selectedFile.size / 1024))} КБ`
    : '';
  const status = fileError ?? (uploading ? 'Прогружаем…' : '');

  return (
    <>
      <div className="card-label">Выгрузка ЕМИСС</div>
      <div className="card" data-testid="integration-upload">
        <div className="row row--stack row--stack-10">
          <div className="row-name">
            Загрузить вручную
            <div className="row-meta">SDMX-XML с портала ЕМИСС: позиции справочника и цены</div>
          </div>
          <input
            type="file"
            ref={fileInputRef}
            accept=".xml,application/xml,text/xml"
            hidden
            onChange={onFileChange}
          />
          <div className="row-btns">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              id="emis-pick"
              onClick={() => fileInputRef.current?.click()}
            >
              Выбрать файл
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              id="emis-upload"
              disabled={!selectedFile || uploading}
              onClick={onUpload}
            >
              Прогрузить
            </button>
          </div>
          <div className="row-meta" hidden={!chip}>{chip}</div>
          <div className={`row-meta${fileError ? ' is-error' : ''}`} hidden={!status}>{status}</div>
        </div>
      </div>
    </>
  );
}

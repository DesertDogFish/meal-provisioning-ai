/* k5195: «Все настройки» панели: реестр §6.6 одной формой -
   группы по префиксу, поиск, контрол по типу, сохранение с валидацией,
   сброс к дефолту, ошибка сервера рядом с полем, описание и дефолт у ключа.
   k5747: живой слой живёт на маршруте /settings, а не в боковой панели.
   Сырой экран владельца не переписывается: это отдельные компоненты. */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { toToolError, toolErrorMessage } from '../api/errors';
import {
  SECRET_PLACEHOLDER,
  createDemoSettingsTools,
  formatSettingValue,
  groupSettingFields,
  settingKindLabel,
  settingUnit,
  type SettingField,
  type SettingsTools,
} from '../api/settings';
import {
  createDemoSettingsHealthTools,
  type SettingsHealth,
  type SettingsHealthTools,
} from '../api/settingsHealth';
import {
  createDemoSettingsTransferTools,
  parseTransferFile,
  transferFileContent,
  type SettingEntry,
  type SettingsTransferTools,
  type TransferResult,
} from '../api/settingsTransfer';
import type { JsonValue } from '../api/types';
import { RawScreen } from '../components/RawScreen';

const SETTINGS_ALL_CSS = `
.setall { display: flex; flex-direction: column; gap: var(--s3); min-width: 0; }
.setall-head h2 { margin: 0; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
.setall-head p { margin: 4px 0 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.setall-toolbar { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
.setall-search { flex: 1; min-width: 180px; }
.setall-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; font-variant-numeric: tabular-nums; }
.setall-group { border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
.setall-group-title { display: flex; align-items: center; gap: var(--s2); margin: 0; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
.setall-group-title .count-chip { margin-left: auto; }
.setall-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--border); }
.setall-row:first-of-type { border-top: 0; }
.setall-row.has-error { box-shadow: inset 3px 0 0 var(--danger); }
.setall-row-head { display: flex; align-items: baseline; gap: var(--s2); justify-content: space-between; }
.setall-key { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); font-weight: 600; overflow-wrap: anywhere; }
.setall-kind { flex: none; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.setall-desc { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.setall-control { display: flex; align-items: center; gap: var(--s2); min-width: 0; }
.setall-control .input, .setall-control .select { flex: 1; min-width: 0; }
.setall-unit { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
.setall-unit .input { flex: 1; min-width: 0; }
.setall-unit span { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
.setall-default { margin: 0; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.setall-default code { font-family: var(--font-mono); }
.setall-actions { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
.setall-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.setall-secret { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; flex: 1; min-width: 0; }
.setall-secret-value { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); }
.setall-secret-value.is-empty { color: var(--text-muted); }
.setall-secret .input { flex: 1 1 220px; min-width: 0; }
.setall-state { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; margin: 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); }
.setall-state.is-error { border-color: var(--danger); color: var(--danger-ink); }
.setall-empty { margin: 0; padding: 16px 12px; border: 1px dashed var(--border); border-radius: var(--r-card); color: var(--text-muted); font-size: var(--fs-small); text-align: center; }
.setall-notice { margin: 0; color: var(--success-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
`;

/* k5235: перенос настроек - компактная секция рядом с реестром и модалка плана. */
const SETTINGS_TRANSFER_CSS = `
.st-transfer { display: flex; flex-direction: column; gap: var(--s2); padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
.st-transfer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s2); flex-wrap: wrap; }
.st-transfer-head h3 { margin: 0; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
.st-transfer-head p { margin: 2px 0 0; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.st-transfer-actions { display: flex; gap: var(--s2); flex-wrap: wrap; }
.st-transfer-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.st-transfer-modal { width: 560px; height: auto; max-height: min(640px, calc(100vh - 32px)); }
.st-transfer-body { flex-direction: column; gap: var(--s2); padding: 16px 24px; overflow: auto; }
.st-transfer-summary { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.st-transfer-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.st-transfer-row { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-card); font-size: var(--fs-small); }
.st-transfer-row.is-skip { color: var(--text-muted); }
.st-transfer-row.is-error { border-color: var(--danger); }
.st-transfer-row code { font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
.st-transfer-values { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
.st-transfer-values .is-new { color: var(--accent-ink); font-weight: 600; }
.st-transfer-hint { margin: 0; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
`;

/* k5248: баннер health-check реестра над формой: счётчики находок, аккордеон и «Скрыть». */
const SETTINGS_HEALTH_CSS = `
.sh-health { display: flex; flex-direction: column; gap: var(--s2); padding: 10px 12px; border: 1px solid var(--warning); border-radius: var(--r-card); background: var(--warning-soft); }
.sh-health.has-invalid { border-color: var(--danger); background: var(--danger-soft); }
.sh-health-head { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
.sh-health-toggle { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; padding: 0; border: 0; background: none; color: var(--text); text-align: left; cursor: pointer; }
.sh-health-toggle:hover { color: var(--accent-ink); }
.sh-health-toggle .i { --sz: 14px; flex: none; color: var(--text-muted); transition: transform var(--dur-fast) var(--ease-out); }
.sh-health-toggle[aria-expanded="true"] .i { transform: rotate(180deg); }
.sh-health-summary { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); font-weight: 600; overflow-wrap: anywhere; }
.sh-health-list { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.sh-health-row { display: flex; align-items: baseline; gap: var(--s2); flex-wrap: wrap; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); font-size: var(--fs-small); line-height: var(--lh-small); }
.sh-health-kind { flex: none; padding: 0 6px; border-radius: var(--r-pill); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
.sh-health-row[data-health="unknown"] .sh-health-kind { background: var(--warning-soft); color: var(--warning-ink); }
.sh-health-row[data-health="invalid"] .sh-health-kind { background: var(--danger-soft); color: var(--danger-ink); }
.sh-health-row[data-health="deprecated"] .sh-health-kind { background: var(--surface-2); color: var(--text-muted); }
.sh-health-row code { font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
.sh-health-detail { color: var(--text-muted); overflow-wrap: anywhere; }
.sh-health .btn-ghost { color: var(--text); }
`;

export interface SettingsAllProps {
  /** Инструменты секции; без них - демо-мок реестра. */
  tools?: SettingsTools;
  /** Инструменты health-check реестра; без них - демо-снимок с находками. */
  healthTools?: SettingsHealthTools;
}

/** Что показать в поле ввода: у секрета - только набранное, никогда не заглушка. */
function draftOf(field: SettingField, drafts: Record<string, JsonValue>): JsonValue {
  return field.key in drafts ? drafts[field.key] : field.value;
}

function isDirty(field: SettingField, draft: JsonValue): boolean {
  if (field.kind === 'number') {
    const value = typeof draft === 'string' && !draft.trim() ? Number.NaN : Number(draft);
    return !Object.is(value, field.value);
  }
  return draft !== field.value;
}

/** Клиентская проверка до запроса: диапазон и реестр проверяет сервер. */
function clientProblem(field: SettingField, draft: JsonValue): string | null {
  switch (field.kind) {
    case 'boolean':
      return typeof draft === 'boolean' ? null : 'Включи или выключи';
    case 'number': {
      if (typeof draft === 'string' && !draft.trim()) return 'Введи число';
      return Number.isFinite(Number(draft)) ? null : 'Введи число';
    }
    case 'select':
      return field.options?.includes(String(draft)) ? null : 'Выбери значение из списка';
    case 'string':
      return typeof draft === 'string' && draft.trim() ? null : 'Строка не может быть пустой';
    case 'secret':
      if (draft === SECRET_PLACEHOLDER) return 'Заглушка <secret> - не секрет: введи новое значение';
      return typeof draft === 'string' && draft ? null : 'Введи новый секрет';
  }
}

function matchesQuery(field: SettingField, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [field.key, field.description, (field.options ?? []).join(' ')].join(' ').toLowerCase().includes(q);
}

interface SettingRowProps {
  field: SettingField;
  draft: JsonValue;
  dirty: boolean;
  error?: string;
  saving: boolean;
  secretOpen: boolean;
  onChange: (value: JsonValue) => void;
  onSave: () => void;
  onReset: () => void;
  onToggleSecret: () => void;
}

function SettingRow({ field, draft, dirty, error, saving, secretOpen, onChange, onSave, onReset, onToggleSecret }: SettingRowProps) {
  const id = 'setall-' + field.key.replace(/[^a-z0-9]+/gi, '-');
  const labelId = id + '-label';
  const descId = id + '-desc';
  const errorId = id + '-error';
  const describedBy = error ? descId + ' ' + errorId : descId;

  const control = (() => {
    switch (field.kind) {
      case 'boolean':
        return (
          <label className="switch">
            <input
              id={id}
              type="checkbox"
              checked={draft === true}
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              onChange={(event) => onChange(event.target.checked)}
            />
            <span className="switch-track" />
          </label>
        );
      case 'number': {
        const unit = settingUnit(field.key);
        const input = (
          <input
            id={id}
            className="input"
            type="number"
            value={typeof draft === 'number' ? draft : String(draft)}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange(event.target.value)}
          />
        );
        return unit ? <div className="setall-unit">{input}<span>{unit}</span></div> : input;
      }
      case 'select':
        return (
          <select
            id={id}
            className="select"
            value={String(draft)}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange(event.target.value)}
          >
            {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        );
      case 'string':
        return (
          <input
            id={id}
            className="input"
            type="text"
            value={String(draft)}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange(event.target.value)}
          />
        );
      case 'secret':
        return (
          <div className="setall-secret">
            <code className={'setall-secret-value' + (field.value === '' ? ' is-empty' : '')}>
              {field.value === '' ? 'не задан' : String(field.value)}
            </code>
            <button className="btn btn-secondary btn-sm" type="button" aria-expanded={secretOpen} onClick={onToggleSecret}>
              {secretOpen ? 'Скрыть ввод' : 'Задать'}
            </button>
            {secretOpen ? (
              <input
                id={id}
                className="input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Новый секрет"
                value={typeof draft === 'string' && draft !== SECRET_PLACEHOLDER ? draft : ''}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                aria-invalid={Boolean(error)}
                onChange={(event) => onChange(event.target.value)}
              />
            ) : null}
          </div>
        );
    }
  })();

  return (
    <div className={'setall-row' + (error ? ' has-error' : '')} data-setting={field.key}>
      <div className="setall-row-head">
        <span className="setall-key" id={labelId}>{field.key}</span>
        <span className="setall-kind">{settingKindLabel(field.kind)}</span>
      </div>
      <p className="setall-desc" id={descId}>{field.description}</p>
      <div className="setall-control">{control}</div>
      <p className="setall-default">По умолчанию: <code>{formatSettingValue(field.defaultValue)}</code></p>
      {error ? <p className="setall-error" id={errorId} role="alert">{error}</p> : null}
      {dirty || error ? (
        <div className="setall-actions">
          <button className="btn btn-primary btn-sm" type="button" onClick={onSave} disabled={saving}>
            {saving ? 'Сохраняю…' : 'Сохранить'}
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onReset} disabled={saving}>
            Сбросить к дефолту
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- перенос настроек (k5235): экспорт файлом и импорт планом ---------- */

export interface SettingsTransferProps {
  /** Инструменты переноса; без них - демо-мок реестра. */
  tools?: SettingsTransferTools;
  /** Скачивание файла: по умолчанию blob-ссылка, тесты подменяют. */
  download?: (fileName: string, content: string) => void;
  /** После применённого импорта: соседний реестр перечитывает значения. */
  onApplied?: () => void;
}

const EXPORT_FILE_NAME = 'orchestrator-settings.json';

function downloadFile(fileName: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Значение в плане: отсутствующее - ∅, пустое - «не задан» (как в CLI). */
function showValue(value: JsonValue): string {
  return value === null ? '∅' : formatSettingValue(value);
}

interface ImportPlan {
  entries: SettingEntry[];
  /** Ответ плана; null - план не построен (ошибка у строки). */
  result: TransferResult | null;
  /** Ошибки по ключам: серверная ошибка строки не теряется в общем баннере. */
  errors: Record<string, string>;
}

interface TransferPlanDialogProps {
  plan: ImportPlan;
  /** Идёт запись: план нельзя закрыть и применить повторно. */
  applying: boolean;
  onCancel: () => void;
  onApply: () => void;
}

/** Модалка плана: «ключ: было → станет», пропуски и ошибки у своих строк. */
function TransferPlanDialog({ plan, applying, onCancel, onApply }: TransferPlanDialogProps) {
  const applyDisabled = !plan.result || plan.result.applied.length === 0 || applying;

  return (
    <>
      <div className="modal-backdrop" aria-hidden="true" onClick={() => { if (!applying) onCancel(); }} />
      <div className="modal st-transfer-modal" role="dialog" aria-modal="true" aria-labelledby="st-transfer-title">
        <div className="modal-head">
          <h2 className="modal-title" id="st-transfer-title">Импорт настроек</h2>
        </div>
        <div className="modal-body st-transfer-body">
          {plan.result ? (
            <p className="st-transfer-summary" role="status">
              Изменится {plan.result.applied.length}, пропущено {plan.result.skipped.length}, без изменений {plan.result.unchanged.length}.
            </p>
          ) : null}
          <ul className="st-transfer-list" aria-label="План импорта">
            {(plan.result?.applied ?? []).map((change) => (
              <li className={'st-transfer-row' + (plan.errors[change.key] ? ' is-error' : '')} data-transfer-key={change.key} key={change.key}>
                <code>{change.key}</code>
                <span className="st-transfer-values">
                  <span>{showValue(change.old)}</span>
                  →
                  <span className="is-new">{showValue(change.new)}</span>
                </span>
                {plan.errors[change.key] ? <p className="st-transfer-error" role="alert">{plan.errors[change.key]}</p> : null}
              </li>
            ))}
            {(plan.result?.skipped ?? []).map((skip) => (
              <li className="st-transfer-row is-skip" data-transfer-key={skip.key} key={skip.key}>
                <code>{skip.key}</code>
                <span className="st-transfer-values">{skip.reason}</span>
              </li>
            ))}
            {plan.result === null
              ? plan.entries.map((entry) => (
                <li className={'st-transfer-row' + (plan.errors[entry.key] ? ' is-error' : '')} data-transfer-key={entry.key} key={entry.key}>
                  <code>{entry.key}</code>
                  {plan.errors[entry.key] ? <p className="st-transfer-error" role="alert">{plan.errors[entry.key]}</p> : null}
                </li>
              ))
              : null}
          </ul>
          {plan.result && plan.result.unchanged.length ? (
            <p className="st-transfer-hint">Без изменений: {plan.result.unchanged.join(', ')}</p>
          ) : null}
        </div>
        <div className="modal-foot">
          <div className="modal-actions">
            <button className="btn btn-secondary" type="button" disabled={applying} onClick={onCancel}>
              Отмена
            </button>
            <button className="btn btn-primary" type="button" disabled={applyDisabled} onClick={onApply}>
              {applying ? 'Применяю…' : 'Применить'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function SettingsTransfer({ tools, download = downloadFile, onApplied }: SettingsTransferProps) {
  const client = useMemo(() => tools ?? createDemoSettingsTransferTools(), [tools]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'plan' | 'apply' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);

  const exportAll = async (): Promise<void> => {
    setBusy('export');
    setError(null);
    setNotice(null);
    try {
      const entries = await client.exportSettings();
      download(EXPORT_FILE_NAME, transferFileContent(entries));
      const masked = entries.filter((entry) => entry.value === SECRET_PLACEHOLDER).length;
      setNotice('Экспорт: ' + entries.length + ' ключей' + (masked ? ', секретов замаскировано: ' + masked : '') + '.');
    } catch (failure) {
      setError(toolErrorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  /** Ошибка строки: сервер вернул field - показываем у ключа, иначе общим баннером. */
  const fieldError = (failure: unknown): { field: string | null; message: string } => {
    const problem = toToolError(failure);
    const field = typeof problem.details?.field === 'string' ? problem.details.field : null;
    return { field, message: toolErrorMessage(failure) };
  };

  const readFile = async (file: File): Promise<void> => {
    setBusy('plan');
    setError(null);
    setNotice(null);
    let entries: SettingEntry[] | null = null;
    try {
      entries = parseTransferFile(await file.text());
      const result = await client.importSettings(entries, { dryRun: true });
      setPlan({ entries, result, errors: {} });
    } catch (failure) {
      const { field, message } = fieldError(failure);
      if (entries && field) setPlan({ entries, result: null, errors: { [field]: message } });
      else setError(message);
    } finally {
      setBusy(null);
    }
  };

  const applyPlan = async (): Promise<void> => {
    if (!plan) return;
    setBusy('apply');
    try {
      const result = await client.importSettings(plan.entries, { dryRun: false });
      setPlan(null);
      setNotice('Импорт: применено ' + result.applied.length + ', пропущено ' + result.skipped.length + ', без изменений ' + result.unchanged.length + '.');
      onApplied?.();
    } catch (failure) {
      const { field, message } = fieldError(failure);
      setPlan((prev) => (prev && field ? { ...prev, errors: { ...prev.errors, [field]: message } } : prev));
      if (!field) setError(message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="st-transfer" aria-label="Перенос настроек">
      <style>{SETTINGS_TRANSFER_CSS}</style>
      <div className="st-transfer-head">
        <div>
          <h3>Перенос настроек</h3>
          <p>Секреты в экспорте маскируются; импорт сначала показывает план «было → станет».</p>
        </div>
        <div className="st-transfer-actions">
          <button className="btn btn-secondary btn-sm" type="button" disabled={busy !== null} onClick={() => void exportAll()}>
            <i className="i i-arrow-down" aria-hidden="true" />
            Экспорт
          </button>
          <button className="btn btn-secondary btn-sm" type="button" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
            <i className="i i-upload" aria-hidden="true" />
            Импорт
          </button>
        </div>
      </div>
      <input
        ref={fileInput}
        className="sr-only"
        type="file"
        accept="application/json,.json"
        aria-label="Файл настроек для импорта"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void readFile(file);
        }}
      />
      {error ? <p className="st-transfer-error" role="alert">{error}</p> : null}
      {notice ? <p className="setall-notice" role="status">{notice}</p> : null}

      {plan ? (
        <TransferPlanDialog
          plan={plan}
          applying={busy === 'apply'}
          onCancel={() => setPlan(null)}
          onApply={() => void applyPlan()}
        />
      ) : null}
    </div>
  );
}

/* ---------- health-check реестра (k5248): баннер находок над формой ---------- */

interface SettingsHealthBannerProps {
  health: SettingsHealth;
}

/**
 * Баннер находок реестра: «unknown N · invalid K · deprecated M», список -
 * аккордеоном, «Скрыть» убирает баннер до следующей загрузки. Находок нет -
 * не рисуется ничего.
 */
function SettingsHealthBanner({ health }: SettingsHealthBannerProps) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const listId = useId();
  const problems = health.unknown.length + health.invalid.length + health.deprecated.length;
  if (hidden || problems === 0) return null;
  const summary = 'unknown ' + health.unknown.length + ' · invalid ' + health.invalid.length + ' · deprecated ' + health.deprecated.length;

  return (
    <section className={'sh-health' + (health.invalid.length ? ' has-invalid' : '')} aria-label="Здоровье реестра настроек">
      <style>{SETTINGS_HEALTH_CSS}</style>
      <div className="sh-health-head">
        <button
          className="sh-health-toggle"
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
        >
          <i className="i i-chev-down" aria-hidden="true" />
          <span className="sh-health-summary">{summary}</span>
        </button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setHidden(true)}>
          Скрыть
        </button>
      </div>
      {open ? (
        <ul className="sh-health-list" id={listId} aria-label="Проблемы реестра настроек">
          {health.unknown.map((item) => (
            <li className="sh-health-row" data-health="unknown" key={'unknown:' + item.key}>
              <span className="sh-health-kind">unknown</span>
              <code>{item.key}</code>
              <span className="sh-health-detail">{item.preview}</span>
            </li>
          ))}
          {health.invalid.map((item) => (
            <li className="sh-health-row" data-health="invalid" key={'invalid:' + item.key}>
              <span className="sh-health-kind">invalid</span>
              <code>{item.key}</code>
              <span className="sh-health-detail">{item.error}</span>
            </li>
          ))}
          {health.deprecated.map((key) => (
            <li className="sh-health-row" data-health="deprecated" key={'deprecated:' + key}>
              <span className="sh-health-kind">deprecated</span>
              <code>{key}</code>
              <span className="sh-health-detail">ключ устарел, значение больше не читается</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function SettingsAll({ tools, healthTools }: SettingsAllProps) {
  const client = useMemo(() => tools ?? createDemoSettingsTools(), [tools]);
  const healthClient = useMemo(() => healthTools ?? createDemoSettingsHealthTools(), [healthTools]);
  const [fields, setFields] = useState<SettingField[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNo, setReloadNo] = useState(0);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, JsonValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [secretOpen, setSecretOpen] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [health, setHealth] = useState<SettingsHealth | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFields(null);
    setLoadError(null);
    client.list().then(
      (list) => {
        if (cancelled) return;
        setFields(list);
        setDrafts({});
        setErrors({});
      },
      (failure: unknown) => {
        if (!cancelled) setLoadError(toolErrorMessage(failure));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client, reloadNo]);

  useEffect(() => {
    let cancelled = false;
    healthClient.check().then(
      (value) => {
        if (!cancelled) setHealth(value);
      },
      () => {
        // Health - подсказка, а не блокер реестра: сбой запроса молчит, форма работает.
        if (!cancelled) setHealth(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [healthClient, reloadNo]);

  const visible = useMemo(() => (fields ?? []).filter((field) => matchesQuery(field, query)), [fields, query]);
  const groups = useMemo(() => groupSettingFields(visible), [visible]);

  const change = (key: string, value: JsonValue) => {
    setDrafts((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setNotice(null);
  };

  const save = async (field: SettingField): Promise<void> => {
    const draft = draftOf(field, drafts);
    const problem = clientProblem(field, draft);
    if (problem) {
      setErrors((prev) => ({ ...prev, [field.key]: problem }));
      return;
    }
    const value: JsonValue = field.kind === 'number' ? Number(draft) : draft;
    setSaving((prev) => ({ ...prev, [field.key]: true }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field.key];
      return next;
    });
    try {
      const saved = await client.set(field.key, value);
      setFields((prev) => prev?.map((item) => (item.key === saved.key ? saved : item)) ?? [saved]);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[field.key];
        return next;
      });
      setSecretOpen((prev) => ({ ...prev, [field.key]: false }));
      setNotice('Сохранено: ' + field.key);
    } catch (failure) {
      setErrors((prev) => ({ ...prev, [field.key]: toolErrorMessage(failure) }));
    } finally {
      setSaving((prev) => ({ ...prev, [field.key]: false }));
    }
  };

  return (
    <section className="setall" aria-label="Все настройки">
      <style>{SETTINGS_ALL_CSS}</style>
      <div className="setall-head">
        <h2>Все настройки</h2>
        <p>Реестр §6.6: значение, тип, дефолт и описание каждого ключа. Секреты показываются заглушкой.</p>
      </div>

      {health ? <SettingsHealthBanner health={health} /> : null}

      <div className="setall-toolbar">
        <input
          className="input setall-search"
          type="search"
          placeholder="Поиск по ключу или описанию"
          aria-label="Поиск по настройкам"
          value={query}
          disabled={fields === null}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="setall-count" role="status">
          {fields === null ? '…' : visible.length + ' из ' + fields.length}
        </span>
      </div>

      <SettingsTransfer onApplied={() => setReloadNo((n) => n + 1)} />

      {notice ? <p className="setall-notice" role="status">{notice}</p> : null}

      {loadError ? (
        <div className="setall-state is-error" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setReloadNo((n) => n + 1)}>Повторить</button>
        </div>
      ) : fields === null ? (
        <p className="setall-state" role="status">Загружаю настройки…</p>
      ) : groups.length === 0 ? (
        <p className="setall-empty">Ничего не найдено{query.trim() ? ' по «' + query.trim() + '»' : ''}.</p>
      ) : (
        groups.map((group) => (
          <section className="setall-group" aria-label={'Группа ' + group.prefix} key={group.prefix}>
            <h3 className="setall-group-title">
              {group.prefix}
              <span className="count-chip">{group.fields.length}</span>
            </h3>
            {group.fields.map((field) => {
              const draft = draftOf(field, drafts);
              return (
                <SettingRow
                  key={field.key}
                  field={field}
                  draft={draft}
                  dirty={isDirty(field, draft)}
                  error={errors[field.key]}
                  saving={saving[field.key] === true}
                  secretOpen={secretOpen[field.key] === true}
                  onChange={(value) => change(field.key, value)}
                  onSave={() => void save(field)}
                  onReset={() => change(field.key, field.defaultValue)}
                  onToggleSecret={() => setSecretOpen((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                />
              );
            })}
          </section>
        ))
      )}
    </section>
  );
}

/* ---------- маршрут /settings (k5747): живой слой внутри сырого S6 ---------- */

/** Пункты навигации S6, у которых есть собственный маршрут. */
const SETTINGS_NAV_ROUTES: Record<string, string> = {
  access: '/settings/access',
  experiments: '/settings/experiments',
};

const SETTINGS_ROUTE_PATHS = new Set(Object.values(SETTINGS_NAV_ROUTES));

/**
 * Ссылки навигации сырого экрана S6 ведут на маршруты (файл владельца не правится),
 * а в содержимое добавляется хост живого слоя: реестр, health и перенос настроек.
 */
function settingsTransform(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('.set-nav-item[data-nav]').forEach((item) => {
    const to = SETTINGS_NAV_ROUTES[item.getAttribute('data-nav') ?? ''];
    if (to) item.setAttribute('href', to);
  });
  const content = doc.querySelector('.settings-content');
  if (content) {
    const host = doc.createElement('div');
    host.dataset.settingsLive = '';
    content.prepend(host);
  }
  return doc.body.innerHTML;
}

/**
 * k5747: /settings - сырой S6 остаётся как есть (навигация и макеты владельца),
 * живой слой монтируется в него порталом - так же, как «Замеры» и «История»
 * в drawer карточки. Боковой панели настройки больше не принадлежат.
 */
export function SettingsRoute() {
  const navigate = useNavigate();
  const anchorRef = useRef<HTMLDivElement>(null);
  const [liveHost, setLiveHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setLiveHost(anchorRef.current?.querySelector<HTMLElement>('[data-settings-live]') ?? null);
  }, []);

  return (
    <>
      <div ref={anchorRef}>
        <RawScreen
          screenKey="06-settings"
          state="models"
          transform={settingsTransform}
          interceptHref={(href) => {
            if (!SETTINGS_ROUTE_PATHS.has(href)) return false;
            navigate(href);
            return true;
          }}
        />
      </div>
      {liveHost ? createPortal(<SettingsAll />, liveHost) : null}
    </>
  );
}


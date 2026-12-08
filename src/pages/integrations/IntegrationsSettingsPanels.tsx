import { useState } from 'react';

import type { IntegrationInfo } from '../../components/EmisSettingsTab';

export interface IntegrationsSettingsPanelsProps {
  rosstatIntegration?: IntegrationInfo;
  loading: boolean;
  syncing: boolean;
  uploading: boolean;
  hasRunningSync: boolean;
  selectedFile: File | null;
  fileError: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  maxUploadLabel: string;
  onConnect: () => void;
  onDisconnect: () => void;
  onSyncPrices: () => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpload: () => void;
}

const INTERVALS = ['выключен', 'каждую минуту', 'каждые 5 мин', 'каждые 15 мин', 'каждые 60 мин'];

/** k1191: секции «Настройки» по integrations-web.html — источники, расписание, загрузка ЕМИСС. */
export default function IntegrationsSettingsPanels(props: IntegrationsSettingsPanelsProps) {
  const [interval] = useState('каждые 60 мин');
  const [ddOpen, setDdOpen] = useState(false);
  const connected = props.rosstatIntegration?.connected ?? false;

  return (
    <>
      <div className="section-label">Источники цен</div>
      <div className="panel" data-testid="integration-sources">
        <div className="rowitem">
          <div>
            ЕМИСС · Росстат
            <small>
              официальные средние цены и наличие
              {props.rosstatIntegration?.lastSyncAt
                ? ` · последний синк: ${new Date(props.rosstatIntegration.lastSyncAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                : ''}
            </small>
          </div>
          <button type="button" className={`btn ${connected ? 'btn-soft' : 'btn-primary'} btn-sm`}
            disabled={props.loading} onClick={connected ? props.onDisconnect : props.onConnect}>
            {connected ? 'Отключить' : 'Подключить'}
          </button>
        </div>
      </div>

      <div className="section-label">Расписание</div>
      <div className="panel" data-testid="integration-schedule">
        <div className="rowitem">
          <div>
            Интервал
            <small>последний автосинк: {props.rosstatIntegration?.lastSyncAt ? 'по расписанию' : 'ещё не было'}</small>
          </div>
          <div className="dd" data-open={ddOpen ? 'true' : 'false'}>
            <button type="button" className="dd-btn" aria-expanded={ddOpen} onClick={() => setDdOpen(v => !v)}>
              <span>{interval}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
            <div className="dd-menu" hidden={!ddOpen}>
              {INTERVALS.map(i => (
                <button key={i} type="button" className="dd-item" aria-selected={interval === i}
                  onClick={() => setDdOpen(false)}>{i}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="rowitem">
          <div>
            Синхронизировать сейчас
            <small>ручной запуск вне расписания</small>
          </div>
          <button type="button" className="btn btn-soft btn-sm" disabled={props.syncing || props.hasRunningSync}
            onClick={props.onSyncPrices}>
            {props.syncing || props.hasRunningSync ? 'Синхронизация…' : 'Синхронизировать'}
          </button>
        </div>
      </div>

      <div className="section-label">Ручная загрузка ЕМИСС</div>
      <div className="panel" data-testid="integration-upload">
        <div className="import-body">
          <input type="file" ref={props.fileInputRef} accept=".xml,application/xml,text/xml" hidden onChange={props.onFileChange} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => props.fileInputRef.current?.click()}>
              Выбрать файл
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!props.selectedFile || props.uploading}
              onClick={props.onUpload}>
              {props.uploading ? 'Прогружаем…' : 'Прогрузить'}
            </button>
            {props.selectedFile && (
              <span className="badge">{props.selectedFile.name} · {Math.max(1, Math.round(props.selectedFile.size / 1024))} КБ</span>
            )}
          </div>
          {(props.fileError || props.selectedFile) && (
            <div className="hint" style={props.fileError ? { color: 'var(--danger)' } : undefined}>
              {props.fileError ?? `Файл до ${props.maxUploadLabel}. После загрузки цены пересчитаются.`}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

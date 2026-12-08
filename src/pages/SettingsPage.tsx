import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, LogOut, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';

import { useAuth } from '../components/AuthProvider';
import { Button } from '../components/Button';
import { useIsMobile } from '../components/FilterSheet';
import Modal from '../components/Modal';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { useOffline } from '../hooks/useOffline';
import { changePassword, updateProfile } from '../api/userProfile';
import { errorDetail } from '../utils/apiError';
import { db } from '../db/indexedDb';
import { syncManager, type SyncState } from '../sync/SyncManager';
import { getSyncSettings, setSyncSettings, subscribeSyncSettings, SYNC_INTERVALS_MIN, type SyncSettings } from '../sync/syncSettings';
import { PASSWORD_MIN_LENGTH, passwordTooShort } from '../utils/validationMessages';
import { getCookFont, getDefaultUnit, getPricesMode, setCookFont, setDefaultUnit, setPricesMode, type CookFont, type PricesMode } from '../utils/preferences';
import { getThemeChoice, setThemeChoice, type ThemeChoice } from '../theme';
import type { UnitOfMeasure } from '../types';

import './SettingsPage.css';

type Section = 'profile' | 'look' | 'units' | 'offline';

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'profile', label: 'Профиль' },
  { id: 'look', label: 'Внешний вид' },
  { id: 'units', label: 'Единицы' },
  { id: 'offline', label: 'Офлайн и данные' },
];

const THEMES: { id: ThemeChoice; label: string }[] = [
  { id: 'dark', label: 'Тёмная' },
  { id: 'light', label: 'Светлая' },
  { id: 'auto', label: 'Системная' },
];

const UNITS: { id: UnitOfMeasure; label: string }[] = [
  { id: 'KG', label: 'кг' },
  { id: 'L', label: 'л' },
  { id: 'PCS', label: 'шт' },
  { id: 'PACK', label: 'уп' },
];

const FONTS: { id: CookFont; label: string }[] = [
  { id: 's', label: 'Мельче' },
  { id: 'm', label: 'Обычный' },
  { id: 'l', label: 'Крупнее' },
];

function defaultSection(raw: string | null): Section {
  return SECTIONS.some((s) => s.id === raw) ? (raw as Section) : 'profile';
}

export default function SettingsPage() {
  const { user, loading, profileError, logout, refresh } = useAuth();
  const { showSuccess, showError } = useToast();
  const { online } = useOffline();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [section, setSection] = useState<Section>(() => defaultSection(params.get('sec')));

  const [name, setName] = useState(() => `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim());
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState('');
  const [theme, setTheme] = useState<ThemeChoice>(() => getThemeChoice());
  const [unit, setUnit] = useState<UnitOfMeasure>(() => getDefaultUnit());
  const [font, setFont] = useState<CookFont>(() => getCookFont());
  const [prices, setPrices] = useState<PricesMode>(() => getPricesMode());

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', repeat: '' });
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [syncSettings, setSyncSettingsState] = useState<SyncSettings>(() => getSyncSettings());
  const [syncing, setSyncing] = useState(false);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    document.title = 'Настройки — Провиант';
    return () => { document.title = 'Провиант'; };
  }, []);

  useEffect(() => {
    if (!user) return;
    setName(`${user.firstName ?? ''} ${user.lastName ?? ''}`.trim());
  }, [user]);

  useEffect(() => {
    const un1 = syncManager.subscribe(setSync);
    const un2 = subscribeSyncSettings(setSyncSettingsState);
    void syncManager.refreshPending();
    return () => { un1(); un2(); };
  }, []);

  // Системная тема может измениться, пока открыт экран с 'auto'.
  useEffect(() => {
    if (theme !== 'auto') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return;
    const apply = () => setThemeChoice('auto');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [theme]);

  const displayName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();

  const selectSection = (id: Section) => {
    setSection(id);
    const next = new URLSearchParams(params);
    next.set('sec', id);
    setParams(next, { replace: true });
  };

  const saveName = async () => {
    const trimmed = name.trim();
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length === 0) { setNameError('Имя не может быть пустым'); return; }
    if (!online) { setNameError('Нет сети: профиль можно только читать из кэша'); return; }
    setNameError('');
    setSavingName(true);
    try {
      // Первое слово — имя, остальное — фамилия (контракт PATCH /users/me).
      await updateProfile({ firstName: parts[0], lastName: parts.slice(1).join(' ') || undefined });
      await refresh();
      showSuccess('Имя сохранено');
    } catch (err) {
      setNameError(errorDetail(err) ?? 'Не удалось сохранить имя');
    } finally {
      setSavingName(false);
    }
  };

  const applyThemeChoice = (choice: ThemeChoice) => {
    setThemeChoice(choice);
    setTheme(choice);
    showSuccess(`Тема: ${THEMES.find((t) => t.id === choice)?.label ?? choice}`);
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordForm.current) { setPasswordError('Введите текущий пароль'); return; }
    if (passwordForm.next.length < PASSWORD_MIN_LENGTH) { setPasswordError(passwordTooShort()); return; }
    if (passwordForm.next !== passwordForm.repeat) { setPasswordError('Пароли не совпадают'); return; }
    if (!online) { setPasswordError('Нет сети: смена пароля недоступна офлайн'); return; }
    setPasswordError('');
    setSavingPassword(true);
    try {
      await changePassword(passwordForm.current, passwordForm.next);
      setPasswordForm({ current: '', next: '', repeat: '' });
      setPasswordOpen(false);
      showSuccess('Пароль изменён');
    } catch (err) {
      const status = (err as { status?: number; error?: { status?: number } })?.status
        ?? (err as { error?: { status?: number } })?.error?.status;
      setPasswordError(status === 401 ? 'Неверный текущий пароль' : (errorDetail(err) ?? 'Не удалось изменить пароль'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    try { await logout(); } catch { /* локальный выход выполнен в любом случае */ }
    navigate('/login', { replace: true });
  };

  const runSync = async () => {
    if (!online) { showError('Нет сети — синхронизация невозможна'); return; }
    setSyncing(true);
    try {
      const result = await syncManager.forceSync();
      if (result.skipped) showError('Синхронизация уже идёт');
      else if (result.failed > 0) showError(`Отправлено ${result.sent}, осталось ${result.failed}`);
      else if (result.sent > 0) showSuccess(`Синхронизировано: ${result.sent}`);
      else showSuccess('Отправлять нечего: очередь пуста');
    } finally {
      setSyncing(false);
    }
  };

  const clearCache = async () => {
    const ok = await confirm({
      title: 'Очистить кэш каталога?',
      message: 'Локальная копия продуктов и блюд будет удалена. На сервере данные останутся.',
      confirmLabel: 'Очистить',
      tone: 'warning',
    });
    if (!ok) return;
    await db.products.clear();
    await db.recipes.clear();
    showSuccess('Кэш каталога очищен');
  };

  const sectionTitle = useMemo(() => SECTIONS.find((s) => s.id === section)?.label ?? '', [section]);
  const isMobile = useIsMobile();

  return (
    <div className="settings-page">
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-settings-head">
          <div className="m-topbar"><h1>Настройки</h1></div>
        </div>
      ) : (
        <div className="page-head" data-testid="settings-page-head">
          <div>
            <h1>Настройки</h1>
            <div className="head-sub">Профиль, внешний вид, единицы, офлайн и данные</div>
          </div>
        </div>
      )}

      {profileError && (
        <p className="hint" role="status" data-testid="settings-profile-error">
          Не удалось обновить профиль с сервера — показаны сохранённые данные.
        </p>
      )}

      <div className="set-grid">
        <div className={`set-nav ${isMobile ? 'hidden' : ''}`} role="tablist" aria-label="Разделы настроек">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={section === s.id}
              data-testid={`settings-nav-${s.id}`}
              onClick={() => selectSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <section className="panel settings-panel" aria-labelledby="settings-panel-title">
          <div className={isMobile ? 'hidden' : 'panel-head'}>
            <div>
              <div className="panel-title" id="settings-panel-title">{sectionTitle}</div>
              <div className="panel-sub">
                {loading ? 'Загружаем профиль…' : displayName || user?.email || 'Профиль'}
              </div>
            </div>
          </div>

          {isMobile && <div className="card-label">Профиль</div>}
          {(isMobile || section === 'profile') && (
            <>
              <div className="set-row">
                <div>
                  <div className="set-label">Имя</div>
                  <div className="set-hint">Видно в походах и в тексте для мессенджера</div>
                </div>
                <div className="settings-inline">
                  <input
                    className="settings-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    aria-label="Имя"
                    data-testid="settings-name"
                    placeholder="Иван Петров"
                  />
                  <Button variant="soft" size="sm" onClick={() => void saveName()} disabled={savingName} data-testid="settings-save-name">{savingName ? 'Сохраняем…' : 'Сохранить'}</Button>
                </div>
                {nameError && <p className="settings-modal__error" role="alert" data-testid="settings-name-error">{nameError}</p>}
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Логин</div>
                  <div className="set-hint">Почта, на неё приходит восстановление. Изменить нельзя</div>
                </div>
                <span className="locked-field" title="Логин изменить нельзя" data-testid="settings-email">
                  <Lock size={14} aria-hidden /> {user?.email ?? '—'}
                </span>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Пароль</div>
                  <div className="set-hint">Не короче {PASSWORD_MIN_LENGTH} символов</div>
                </div>
                <Button variant="soft" size="sm" onClick={() => setPasswordOpen(true)} data-testid="settings-change-password">Изменить</Button>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Выйти из аккаунта</div>
                  <div className="set-hint">Данные походов останутся на сервере</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void handleLogout()} data-testid="settings-logout">
                  <LogOut size={15} aria-hidden /> Выйти
                </Button>
              </div>
            </>
          )}

          {isMobile && <div className="card-label">Внешний вид</div>}
          {(isMobile || section === 'look') && (
            <>
              <div className="set-row">
                <div>
                  <div className="set-label">Тема</div>
                  <div className="set-hint">Тёмная по умолчанию — как в приложении</div>
                </div>
                <div className="seg set-seg" role="group" aria-label="Тема">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={theme === t.id}
                      className={theme === t.id ? 'active' : ''}
                      data-testid={`settings-theme-${t.id}`}
                      onClick={() => applyThemeChoice(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Шрифт при готовке</div>
                  <div className="set-hint">Размер текста на экране рецепта</div>
                </div>
                <div className="seg set-seg" role="group" aria-label="Шрифт при готовке">
                  {FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={font === f.id}
                      className={font === f.id ? 'active' : ''}
                      data-testid={`settings-font-${f.id}`}
                      onClick={() => { setCookFont(f.id); setFont(f.id); showSuccess(`Шрифт: ${f.label}`); }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {isMobile && <div className="card-label">Единицы</div>}
          {(isMobile || section === 'units') && (
            <>
              <div className="set-row">
                <div>
                  <div className="set-label">Единица по умолчанию</div>
                  <div className="set-hint">Для новых продуктов в каталоге</div>
                </div>
                <div className="seg set-seg" role="group" aria-label="Единица по умолчанию">
                  {UNITS.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={unit === u.id}
                      className={unit === u.id ? 'active' : ''}
                      data-testid={`settings-unit-${u.id}`}
                      onClick={() => { setDefaultUnit(u.id); setUnit(u.id); showSuccess(`Единица по умолчанию: ${u.label}`); }}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Цены в закупке</div>
                  <div className="set-hint">Что показывать, пока чеки не введены</div>
                </div>
                <div className="seg set-seg" role="group" aria-label="Цены в закупке">
                  <button type="button" aria-pressed={prices === 'auto'} className={prices === 'auto' ? 'active' : ''} data-testid="settings-prices-auto" onClick={() => { setPricesMode('auto'); setPrices('auto'); showSuccess('Цены: примерно (≈)'); }}>Примерно (≈)</button>
                  <button type="button" aria-pressed={prices === 'none'} className={prices === 'none' ? 'active' : ''} data-testid="settings-prices-none" onClick={() => { setPricesMode('none'); setPrices('none'); showSuccess('Цены: не показывать'); }}>Не показывать</button>
                </div>
              </div>
            </>
          )}

          {isMobile && <div className="card-label">Офлайн и данные</div>}
          {(isMobile || section === 'offline') && (
            <>
              <div className="set-row">
                <div>
                  <div className="set-label">Очередь синхронизации</div>
                  <div className="set-hint" data-testid="settings-sync-state">
                    {online ? 'Онлайн' : 'Офлайн'} · {sync.pending > 0 ? `${sync.pending} ждут отправки` : 'всё отправлено'}
                  </div>
                </div>
                <span className="badge ok" data-testid="settings-online-badge">{online ? 'ок' : 'офлайн'}</span>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Синхронизировать сейчас</div>
                  <div className="set-hint">Отправить локальные изменения на сервер</div>
                </div>
                <Button variant="soft" size="sm" onClick={() => void runSync()} disabled={syncing || !online} data-testid="settings-sync-now">
                  <RefreshCw size={15} aria-hidden className={syncing ? 'animate-spin' : undefined} /> Синхронизировать
                </Button>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Автосинхронизация</div>
                  <div className="set-hint">Как часто отправлять очередь</div>
                </div>
                <select
                  className="settings-select"
                  aria-label="Интервал автосинхронизации"
                  data-testid="settings-sync-interval"
                  value={syncSettings.enabled ? String(syncSettings.intervalMin) : '0'}
                  onChange={(e) => {
                    const minutes = Number(e.target.value);
                    setSyncSettings({ enabled: minutes > 0, intervalMin: minutes });
                  }}
                >
                  <option value="0">Выключена</option>
                  {SYNC_INTERVALS_MIN.map((m) => <option key={m} value={String(m)}>Каждые {m} мин</option>)}
                </select>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Кэш каталога</div>
                  <div className="set-hint">Локальная копия продуктов и блюд для офлайна</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void clearCache()} data-testid="settings-clear-cache">
                  <Trash2 size={15} aria-hidden /> Очистить
                </Button>
              </div>
            </>
          )}
        </section>
      </div>

      {dialog}

      {passwordOpen && (
        <Modal onClose={() => setPasswordOpen(false)}>
          <form className="settings-modal" onSubmit={savePassword} aria-label="Смена пароля">
            <h2 className="settings-modal__title"><ShieldCheck size={18} aria-hidden /> Смена пароля</h2>
            <label className="settings-field">
              <span>Текущий пароль</span>
              <input type="password" aria-label="Текущий пароль" autoComplete="current-password" value={passwordForm.current} onChange={(e) => setPasswordForm((p) => ({ ...p, current: e.target.value }))} data-testid="settings-password-current" />
            </label>
            <label className="settings-field">
              <span>Новый пароль</span>
              <input type="password" aria-label="Новый пароль" autoComplete="new-password" value={passwordForm.next} onChange={(e) => setPasswordForm((p) => ({ ...p, next: e.target.value }))} data-testid="settings-password-next" />
            </label>
            <label className="settings-field">
              <span>Повторите новый пароль</span>
              <input type="password" aria-label="Повторите новый пароль" autoComplete="new-password" value={passwordForm.repeat} onChange={(e) => setPasswordForm((p) => ({ ...p, repeat: e.target.value }))} data-testid="settings-password-repeat" />
            </label>
            {passwordError && <p className="settings-modal__error" role="alert" data-testid="settings-password-error">{passwordError}</p>}
            <div className="settings-modal__actions">
              <Button variant="ghost" type="button" onClick={() => setPasswordOpen(false)}>Отмена</Button>
              <Button variant="primary" type="submit" disabled={savingPassword} data-testid="settings-password-submit">{savingPassword ? 'Сохраняем…' : 'Сохранить'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

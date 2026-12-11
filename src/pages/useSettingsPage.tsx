import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAuth } from '../components/AuthProvider';
import { useIsMobile } from '../components/FilterSheet';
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

export function useSettingsPage() {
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

  /** Единственный владелец настройки: пишет в localStorage и уведомляет подписчиков. */
  const updateSyncSettings = (patch: Partial<SyncSettings>) => {
    setSyncSettingsState(setSyncSettings(patch));
  };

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
    if (savingName) return;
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
    if (!passwordForm.next) { setPasswordError('Введите новый пароль'); return; }
    if (passwordForm.next.length < PASSWORD_MIN_LENGTH) { setPasswordError(passwordTooShort()); return; }
    if (!passwordForm.repeat) { setPasswordError('Повторите новый пароль'); return; }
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

  /** Открыть форму пароля с чистым текстом ошибки (модалка/лист). */
  const openPassword = () => { setPasswordError(''); setPasswordOpen(true); };

  return {
    SECTIONS, section, sectionTitle, selectSection, isMobile, profileError, loading, displayName, user,
    name, setName, saveName, nameError, passwordOpen, setPasswordOpen, openPassword, savePassword,
    passwordForm, setPasswordForm, passwordError, savingPassword, handleLogout,
    theme, applyThemeChoice, THEMES, font, setFont, unit, setUnit, prices, setPrices,
    online, sync, syncSettings, setSyncSettings: updateSyncSettings, SYNC_INTERVALS_MIN, savingName, syncing,
    clearCache, dialog, FONTS, UNITS, PASSWORD_MIN_LENGTH, showSuccess, setCookFont, setDefaultUnit, setPricesMode, runSync,
  };
}

import { Lock, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '../components/Button';
import CustomSelect from '../components/CustomSelect';

import SettingsPasswordModal from './settings/SettingsPasswordModal';
import type { useSettingsPage } from './useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/** Десктопные «Настройки» — `provisions/design-lab/settings-web.html`. */
export default function SettingsWebView({ vm }: { vm: Vm }) {
  const { SECTIONS, section, sectionTitle, selectSection, profileError, loading, displayName, user, name, setName, saveName, nameError, savingName, openPassword, handleLogout, theme, applyThemeChoice, THEMES, font, setFont, unit, setUnit, prices, setPrices, online, sync, syncSettings, setSyncSettings, syncing, SYNC_INTERVALS_MIN, clearCache, dialog, FONTS, UNITS, PASSWORD_MIN_LENGTH, showSuccess, setCookFont, runSync, setDefaultUnit, setPricesMode } = vm;
  return (
    <div className="settings-page">
      <div className="page-head" data-testid="settings-page-head">
        <div>
          <h1>Настройки</h1>
          <div className="head-sub">Профиль, внешний вид, единицы, офлайн и данные</div>
        </div>
      </div>

      {profileError && (
        <p className="hint" role="status" data-testid="settings-profile-error">
          Не удалось обновить профиль с сервера — показаны сохранённые данные.
        </p>
      )}

      <div className="set-grid">
        <div className="set-nav" role="tablist" aria-label="Разделы настроек">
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
          <div className="panel-head">
            <div>
              <div className="panel-title" id="settings-panel-title">{sectionTitle}</div>
              <div className="panel-sub">
                {loading ? 'Загружаем профиль…' : displayName || user?.email || 'Профиль'}
              </div>
            </div>
          </div>

          {section === 'profile' && (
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
                    onChange={(e) => setName(e.target.value)} onBlur={() => void saveName()}
                    disabled={savingName}
                    aria-busy={savingName}
                    aria-label="Имя"
                    data-testid="settings-name"
                    placeholder="Иван Петров"
                  />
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
                <Button variant="soft" size="sm" onClick={() => openPassword()} data-testid="settings-change-password">Изменить</Button>
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Выйти из аккаунта</div>
                  <div className="set-hint">Данные походов останутся на сервере</div>
                </div>
                <a className="btn btn-ghost btn-sm" href="/login" onClick={(e) => { e.preventDefault(); void handleLogout(); }} data-testid="settings-logout">Выйти</a>
              </div>
            </>
          )}

          {section === 'look' && (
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

          {section === 'units' && (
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

          {section === 'offline' && (
            <>
              <Link
                className="set-row"
                to="/sync"
                data-testid="settings-sync-queue"
                style={{ color: 'inherit', textDecoration: 'none' }}
              >
                <div>
                  <div className="set-label">Очередь синхронизации</div>
                  <div className="set-hint" data-testid="settings-sync-state">
                    {online ? 'Онлайн' : 'Офлайн'} · {sync.pending > 0 ? `${sync.pending} ждут отправки` : 'всё отправлено'}
                  </div>
                </div>
                <span className={`badge ${online ? 'ok' : 'warn'}`} data-testid="settings-online-badge">{online ? 'ок' : 'офлайн'}</span>
              </Link>
              <div className="set-row">
                <div>
                  <div className="set-label">Автосинхронизация</div>
                  <div className="set-hint">Как часто отправлять очередь</div>
                </div>
                <CustomSelect
                  ariaLabel="Интервал автосинхронизации"
                  value={syncSettings.enabled ? String(syncSettings.intervalMin) : '0'}
                  onChange={(v) => setSyncSettings({ enabled: Number(v) > 0, intervalMin: Number(v) })}
                  options={[{ value: '0', label: 'Выключена' }, ...SYNC_INTERVALS_MIN.map((m) => ({ value: String(m), label: 'Каждые ' + m + ' мин' }))]}
                />
              </div>
              <div className="set-row">
                <div>
                  <div className="set-label">Синхронизировать сейчас</div>
                  <div className="set-hint">Отправить локальные изменения на сервер</div>
                </div>
                <Button variant="soft" size="sm" onClick={() => void runSync()} disabled={syncing} data-testid="settings-sync">
                  {syncing ? 'Синхронизируем…' : 'Синхронизировать'}
                </Button>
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

      <SettingsPasswordModal vm={vm} />
    </div>
  );
}

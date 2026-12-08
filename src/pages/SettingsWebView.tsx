import { ChevronLeft } from 'lucide-react';
import { Lock, ShieldCheck, Trash2 } from 'lucide-react';

import { Button } from '../components/Button';
import CustomSelect from '../components/CustomSelect';
import Modal from '../components/Modal';

import type { useSettingsPage } from './useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

export default function SettingsWebView({ vm }: { vm: Vm }) {
  const { SECTIONS, section, sectionTitle, selectSection, isMobile, profileError, loading, displayName, user, name, setName, saveName, nameError, passwordOpen, setPasswordOpen, savePassword, passwordForm, setPasswordForm, passwordError, savingPassword, handleLogout, theme, applyThemeChoice, THEMES, font, setFont, unit, setUnit, prices, setPrices, online, sync, syncSettings, setSyncSettings, SYNC_INTERVALS_MIN, clearCache, dialog, FONTS, UNITS, PASSWORD_MIN_LENGTH, showSuccess, setCookFont, runSync, setDefaultUnit, setPricesMode } = vm;
  return (
    <div className="settings-page">
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-settings-head">
          <div className="m-topbar">
            <button type="button" className="ico" aria-label="Назад" onClick={() => window.history.back()}><ChevronLeft size={20} /></button>
            <h1>Настройки</h1>
          </div>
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
        {!isMobile && <div className="set-nav" role="tablist" aria-label="Разделы настроек">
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
        </div>}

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
                    onChange={(e) => setName(e.target.value)} onBlur={() => void saveName()}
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
                <Button variant="soft" size="sm" onClick={() => setPasswordOpen(true)} data-testid="settings-change-password">Изменить</Button>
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
                <Button variant="soft" size="sm" onClick={() => void runSync()} data-testid="settings-sync">Синхронизировать</Button>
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

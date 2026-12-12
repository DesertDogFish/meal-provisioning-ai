import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { api } from '../api/client';
import { PASSWORD_MIN_LENGTH, passwordTooShort } from '../utils/validationMessages';
import { useAuth } from '../components/AuthProvider';
import { resolveScreenState } from '../components/ScreenState';
import seaLogin from '../assets/atmosphere/sea-login.webp';
import BrandMark from '../components/BrandMark';
import { useOffline } from '../hooks/useOffline';
import { errorDetail } from '../utils/apiError';
import { saveTokens } from '../db/authStorage';
import './login.css';

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
}

/**
 * k1171: экран входа переписан целиком по provisions/design-lab/login-web.html.
 * Структура макета: фон bg-0 + арт + вуаль 48/74/90, бренд-блок (44/r12/grad-brand),
 * карточка 420 (pad 22, r16), табы Войти/Регистрация, поля 44/r12/bg-2,
 * кнопка 44 (48 на мобайле), ошибка badge warn, подсказка и строка сессии.
 */
export default function LoginPage() {
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { online } = useOffline();
  const { user, refresh } = useAuth();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!online) {
      setError('Нет соединения. Первый вход и регистрация требуют интернета.');
      return;
    }
    setLoading(true);
    try {
      if (isRegister) {
        if (!firstName || !lastName || !email || !password) {
          setError('Заполните все поля');
          return;
        }
        if (password.length < PASSWORD_MIN_LENGTH) {
          setError(passwordTooShort());
          return;
        }
        const reg = await api.post<AuthResponse>('/auth/register', { email, password, firstName, lastName });
        localStorage.setItem('accessToken', reg.accessToken);
        localStorage.setItem('refreshToken', reg.refreshToken);
        void saveTokens(reg.accessToken, reg.refreshToken).catch(() => {});
        await refresh();
        navigate('/trips');
      } else {
        if (!email || !password) {
          setError('Введите email и пароль');
          return;
        }
        const response = await api.post<AuthResponse>('/auth/login', { email, password });
        localStorage.setItem('accessToken', response.accessToken);
        localStorage.setItem('refreshToken', response.refreshToken);
        void saveTokens(response.accessToken, response.refreshToken).catch(() => {});
        await refresh();
        navigate('/trips');
      }
    } catch (err) {
      setError(errorDetail(err) ?? 'Ошибка авторизации');
    } finally {
      setLoading(false);
    }
  };

  const brand = (
    <div className="auth-brand">
      <span className="auth-mark" aria-hidden="true"><BrandMark size={26} /></span>
      <div>
        <div className="auth-title">Провиант</div>
        <div className="auth-sub auth-sub--web">Планировщик питания для походов и яхт</div>
        <div className="auth-sub auth-sub--mobile">Питание для походов и яхт</div>
      </div>
    </div>
  );

  return (
    <div className="auth-page">
      <div className="auth-art" aria-hidden="true" style={{ backgroundImage: `url(${seaLogin})` }} />
      <div className="auth-veil" aria-hidden="true" />
      <div className="auth-content">
        {brand}

        {user ? (
          <div className="auth-card" style={{ textAlign: 'center' }}>
            <p className="auth-session" style={{ margin: 0 }} data-testid="login-greeting">
              Вы вошли как <b>{user.firstName || user.lastName || user.email}</b>
            </p>
            <div className="auth-session">
              <button type="button" className="auth-submit" style={{ marginTop: 16 }} onClick={() => navigate('/trips')} data-testid="login-enter">
                Продолжить
              </button>
            </div>
          </div>
        ) : (
          <div className="auth-card">
            <div id="auth-tabs" className="auth-tabs" role="tablist" aria-label="Вход или регистрация">
              <button type="button" role="tab" aria-selected={!isRegister}
                onClick={() => { setIsRegister(false); setError(''); }}>Войти</button>
              <button type="button" role="tab" aria-selected={isRegister}
                onClick={() => { setIsRegister(true); setError(''); }}>Регистрация</button>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              {isRegister && (
                <div className="auth-fields">
                  <div className="auth-field">
                    <label htmlFor="login-first-name">Имя</label>
                    <input id="login-first-name" name="firstName" autoComplete="given-name" type="text"
                      value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Иван" />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="login-last-name">Фамилия</label>
                    <input id="login-last-name" name="lastName" autoComplete="family-name" type="text"
                      value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Петров" />
                  </div>
                </div>
              )}

              <div className="auth-field">
                <label htmlFor="login-email">Email</label>
                <input id="login-email" name="email" autoComplete="email" type="email"
                  value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ivan@example.com" />
              </div>

              <div className="auth-field">
                <label htmlFor="login-password">Пароль</label>
                <div className="auth-pass">
                  <input id="login-password" name="password"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    type={showPassword ? 'text' : 'password'}
                    value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
                  <button type="button" className="auth-eye" aria-pressed={showPassword}
                    aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    onClick={() => setShowPassword((v) => !v)}>
                    {showPassword ? 'Скрыть' : 'Показать'}
                  </button>
                </div>
              </div>

              {resolveScreenState({ error }) === 'error' && <div id="login-error" className="auth-error" role="alert">{error}</div>}

              <button type="submit" className="auth-submit" disabled={loading}>
                {loading ? 'Проверяем…' : isRegister ? 'Зарегистрироваться' : 'Войти'}
              </button>

              {/* Демо-креды с формы убраны: логин/пароль не должны висеть на
                  экране входа ни в mock, ни в real-режиме. Подсказка осталась
                  только там, где она по делу — требование к паролю при регистрации.
                  Сами демо-аккаунты живут в src/api/mockState.ts и в доках. */}
              {isRegister && (
                <div className="auth-hint">
                  Пароль от 8 символов. Аккаунт сохранится в этом браузере.
                </div>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

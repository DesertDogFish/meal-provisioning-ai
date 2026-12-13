/**
 * BL-66 (аудит 02.11.2026, usability): явный 404 вместо молчаливого редиректа.
 *
 * Раньше catch-all `path="*"` в `App.tsx` вёл всех на `/login`: аутентифицированный
 * пользователь с опечаткой в URL проходил через LoginPage и оказывался на `/trips`
 * без единого объяснения («куда меня перебросило?»).
 *
 * Теперь catch-all = ProtectedRoute → Layout → эта страница:
 *  - вне сессии — прежний редирект на `/login` (ProtectedRoute), логин работает как раньше;
 *  - в сессии — «Страница не найдена» + рабочий выход, без тупика.
 *
 * п.17 (UX-список владельца): после рестарта оболочка восстанавливает последний URL, и он
 * может не совпасть ни с одним маршрутом. Холодный старт определяем по ключу записи
 * истории: у самой первой записи react-router его нет (у BrowserRouter это всегда
 * 'default'), все навигации внутри приложения получают свои ключи. Поэтому холодный
 * старт по-прежнему уводит на `/trips`, а 404 показывается только для навигации внутри
 * сессии (раньше был флаг booting, который снимался таймером через 0 мс).
 *
 * k2473 (13.12.2026): экран перенесён с Tailwind-карточки на легаси-токенах на макеты
 * design-lab. Веб и мобильная версии — РАЗНЫЕ компоненты со СВОИМИ css-файлами
 * (not-found-web.css / not-found-mobile.css, разные скоупы): правка одного вида не
 * меняет другой. Выбор ветки по ширине — как у SyncPage (useIsMobile).
 */
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useIsMobile } from '../components/FilterSheet';

import NotFoundMobile from './notFound/NotFoundMobile';
import NotFoundWeb from './notFound/NotFoundWeb';

export default function NotFoundPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const coldStart = location.key === 'default';

  useEffect(() => {
    if (coldStart) navigate('/trips', { replace: true });
  }, [coldStart, navigate]);

  const isMobile = useIsMobile();
  return isMobile ? <NotFoundMobile /> : <NotFoundWeb />;
}

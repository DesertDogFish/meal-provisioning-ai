import { Link, useLocation, useNavigate } from 'react-router-dom';

import '../../styles/not-found-web.css';

/**
 * k2473: веб-версия 404 — 1:1 provisions/design-lab/not-found-web.html.
 *
 * Стили только в not-found-web.css и только под скоупом `.nf-web`; мобильная
 * версия (NotFoundMobile) импортирует свой файл. Общего css у веток нет.
 *
 * Отличия от макета сознательные:
 *  - в чипе адреса РЕАЛЬНЫЙ путь из useLocation (в макете он статичный);
 *  - «Вернуться назад» — кнопка с navigate(-1), а не ссылка на /trips;
 *  - холодный старт (location.key === 'default') по-прежнему уводит на /trips —
 *    это поведение BL-66/п.17 оставлено в NotFoundPage.
 */
export default function NotFoundWeb() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const url = pathname + search;

  return (
    <div className="nf-web">
      <div className="nf" data-testid="not-found-page">
        <div className="nf-code" aria-hidden="true">404</div>
        <div className="nf-body">
          <span className="nf-eyebrow">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z" />
              <path d="M3 3l18 18" />
            </svg>
            Ошибка 404
          </span>
          <h1>Такой страницы нет</h1>
          <p>Адрес скопирован с ошибкой или страница переехала. Походы, блюда и каталог на месте — начните оттуда.</p>
          <div className="nf-url" title="Адрес, по которому пришли">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" />
              <path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" />
            </svg>
            <b>{url}</b>
          </div>
          <div className="nf-actions">
            <Link className="btn btn-primary" to="/trips" data-testid="not-found-cta">К списку походов</Link>
            <button type="button" className="nf-back" onClick={() => navigate(-1)} data-testid="not-found-back">
              Вернуться назад
            </button>
          </div>
        </div>
      </div>

      <div className="nf-hint">
        <span>Часто нужно</span>
        <Link to="/trips">Походы</Link>
        <Link to="/recipes">Блюда</Link>
        <Link to="/products">Продукты</Link>
        <Link to="/settings">Настройки</Link>
      </div>
    </div>
  );
}

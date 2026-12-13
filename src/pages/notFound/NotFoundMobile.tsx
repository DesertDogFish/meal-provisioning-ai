import { Link, useLocation, useNavigate } from 'react-router-dom';

import '../../styles/not-found-mobile.css';

/**
 * k2473: мобильная 404 — 1:1 provisions/design-lab/m-not-found.html.
 *
 * Без топбара и без строки «Часто нужно»: навигацию держит док (AppDock в Layout).
 * Стили только в not-found-mobile.css под скоупом `.m-not-found`; веб-ветка
 * (NotFoundWeb) свой css не делит с этой.
 *
 * В чипе адреса реальный путь из useLocation (в макете статичный), «назад» —
 * navigate(-1), CTA ведёт на /trips. Холодный старт обрабатывает NotFoundPage.
 */
export default function NotFoundMobile() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const url = pathname + search;

  return (
    <div className="m-not-found" data-testid="not-found-page">
      <div className="nf-code" aria-hidden="true">404</div>
      <span className="nf-eyebrow">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z" />
          <path d="M3 3l18 18" />
        </svg>
        Ошибка 404
      </span>
      <h1>Такой страницы нет</h1>
      <p>Адрес скопирован с ошибкой или страница переехала.</p>
      <div className="nf-url" title="Адрес, по которому пришли">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" />
          <path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" />
        </svg>
        <b>{url}</b>
      </div>
      <div className="nf-actions">
        <Link className="btn btn-primary" to="/trips" data-testid="not-found-cta">К походам</Link>
        <button type="button" className="nf-back" onClick={() => navigate(-1)} data-testid="not-found-back">
          Вернуться назад
        </button>
      </div>
    </div>
  );
}

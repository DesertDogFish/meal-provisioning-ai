import { useEffect, useState } from 'react';

/**
 * Мобильная кнопка «наверх» по provisions/design-lab/app.js:42–58:
 * появляется после 420px прокрутки, плавно возвращает на верх страницы.
 * Класс `scroll-top-btn` общий с production-стилями; `is-on` — маркер видимости
 * из макета (включение RI/ARIA и геометрия — в styles/trip-scroll-top.css).
 */
export default function ScrollTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 420);
    onScroll(); // восстановленная позиция скролла уже может быть ниже порога
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <button
      type="button"
      className={`scroll-top-btn${visible ? ' is-on' : ''}`}
      data-testid="scroll-top-btn"
      aria-label="Вернуться наверх страницы"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}

import { Button } from '../components/Button';

// Токены дизайн-системы проекта (уже внутри репозитория).
import '../../provisions/design-pack/tokens.css';

export default function DesignSystemPage() {
  return (
    <div style={{ background: 'var(--bg-0)', color: 'var(--text-1)', minHeight: '100vh', fontFamily: 'var(--font-body)', lineHeight: 1.6 }}>
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '40px 20px' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(32px, 5vw, 56px)', margin: '0 0 8px 0', color: 'var(--text-1)' }}>Дизайн-система «Провиант»</h1>
        <p style={{ color: 'var(--text-2)', margin: '0 0 32px 0', fontSize: '16px' }}>Все компоненты и токены в одном месте — часть проекта, живут в `provisions/design-pack/`.</p>

        {/* Типографика */}
        <section style={{ marginBottom: '40px' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 12px 0', color: 'var(--text-1)' }}>Типографика</h2>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(36px, 5.6vw, 64px)', margin: '0 0 10px 0', color: 'var(--text-1)' }}>Заголовок Display</h1>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 10px 0', fontWeight: 700, color: 'var(--text-1)' }}>Заголовок H2</h2>
          <p style={{ fontSize: '16px', color: 'var(--text-2)', maxWidth: '620px', margin: '0 0 8px 0' }}>Основной текст абзаца — читаемый и нейтральный.</p>
          <p style={{ fontSize: '14px', color: 'var(--text-3)' }}>Подпись / мелкий вспомогательный текст.</p>
        </section>

        {/* Кнопки */}
        <section style={{ marginBottom: '40px' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 12px 0', color: 'var(--text-1)' }}>Кнопки</h2>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <Button variant="primary">Основная</Button>
            <Button variant="ghost">Призрачная</Button>
            <Button variant="soft">Мягкая</Button>
            <Button variant="danger">Опасная</Button>
            <Button variant="primary" size="sm">Маленькая</Button>
            <Button variant="primary" disabled>Заблокированная</Button>
          </div>
        </section>

        {/* Карточка */}
        <section style={{ marginBottom: '40px' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 12px 0', color: 'var(--text-1)' }}>Карточка</h2>
          <div style={{ background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 'var(--r-lg)', padding: '24px', boxShadow: 'var(--shadow-1)', maxWidth: '420px' }}>
            <h3 style={{ fontFamily: 'var(--font-display)', margin: '0 0 8px 0', fontSize: '18px', color: 'var(--text-1)' }}>Карточка похода</h3>
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '14px' }}>Описание внутри карточки похода.</p>
          </div>
        </section>

        {/* Тег и ссылка */}
        <section>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 12px 0', color: 'var(--text-1)' }}>Тег и ссылка</h2>
          <span style={{ display: 'inline-flex', alignItems: 'center', height: '24px', padding: '0 10px', borderRadius: 'var(--r-pill)', background: 'color-mix(in srgb, var(--amber-500) 12%, var(--bg-2))', color: 'var(--amber-500)', fontSize: '12px', fontWeight: 600 }}>Активно</span>
          &nbsp;&nbsp;
          <a href="#" style={{ color: 'var(--wave-300)', textDecoration: 'none' }}>Текстовая ссылка</a>
        </section>
      </div>
    </div>
  );
}

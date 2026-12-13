// Pixel-parity: иконки дока — точные SVG из trip2.html:313–318 (не lucide-аналоги).

/**
 * Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 2): продуктовый
 * сценарий похода линейный — ① Меню → ② Проверка → ③ Магазин → ④ Чеки и итог
 * (trip-workflow-redesign п.1: переименовано 03.11.2026; id/URL `shopping` прежние).
 * На мобильном — фиксированный нижний таб-бар (иконка + подпись + номер/
 * галочка, тач ≥56px, safe-area-inset-bottom). На десктопе блок скрыт —
 * там прежний .seg из 4 пунктов (рендерит TripDetailPage).
 *
 * UX-осмотр 31.10 (подзадача 5, KB-33): верхний степпер-прогресс УДАЛЁН.
 * На 390px он давал второй кликабельный переключатель этапов (третьим был
 * протёкший из-под `hidden` десктопный .seg) и обрезался справа на 21px.
 * Единственная мобильная навигация этапов — нижний таб-бар; прогресс показывают
 * бейджи таб-бара (мини-степпер полосы сводки удалён вместе с TripSummaryPanel — k1677).
 * Решение — в DESIGN_MIGRATION.md (R11).
 *
 * Компонент презентационный: статусы этапов приходят props'ами из
 * готовности похода (utils/readiness) — дублей состояния нет.
 */
export type StageId = 'menu' | 'shopping' | 'store' | 'checks' | 'ready'; // ready — redesign п.5

export interface StageMeta {
  id: StageId;
  num: number;
  label: string;
  icon: React.ReactNode;
}

const dockIcon = (paths: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    {paths}
  </svg>
);

export const STAGES: StageMeta[] = [
  { id: 'menu', num: 1, label: 'Меню', icon: dockIcon(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>) },
  { id: 'shopping', num: 2, label: 'Состав', icon: dockIcon(<><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 14l2 2 4-4"/></>) },
  { id: 'store', num: 3, label: 'Магазин', icon: dockIcon(<><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.6 11h11L21 7H6"/></>) },
  { id: 'checks', num: 4, label: 'Чеки', icon: dockIcon(<><path d="M5 3h14v18l-7-4-7 4z"/><path d="M9 8h6M9 12h6"/></>) },
  // redesign п.5: ⑤ «Поход готов» — отчёт стал этапом воркфлоу (?stage=ready)
  { id: 'ready', num: 5, label: 'Итог', icon: dockIcon(<><path d="M4 21V4M4 4h13l-2 4 2 4H4"/></>) },
];

/** Старые id вкладок и значения ?stage= до введения этапов → этап. */
export function parseStage(raw: string | null | undefined): StageId {
  switch (raw) {
    case 'menu':
    case 'shopping':
    case 'dayShopping':
    case 'person':
      return raw === 'menu' ? 'menu' : 'shopping';
    case 'checklist':
    case 'store':
      return 'store';
    case 'overrides':
    case 'checks':
      return 'checks';
    case 'ready': // redesign п.5
      return 'ready';
    default:
      return 'menu';
  }
}

export interface StageTabBarProps {
  stage: StageId;
  onStage: (s: StageId) => void;
  /** этап завершён: меню собрано / список сформирован / всё взято / чеки введены */
  done: Record<StageId, boolean>;
  testId?: string;
}

export function StageTabBar({ stage, onStage, done, testId }: StageTabBarProps) {
  // k1238: пройденные этапы закрашиваются (макет: dock b[data-done="1"]).
  return (
    <>
      {/* Нижний таб-бар (мобильный) — ЕДИНСТВЕННЫЙ переключатель этапов на mobile */}
      <nav className="stage-bar" aria-label="Этапы похода" data-testid={testId ?? 'stage-bar'}>
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            // k2450: у текущего этапа только «здесь» — макет (trip2.html:101–106) не совмещает
            // data-cur и data-done; подтверждённость показывает цвет у остальных этапов.
            className={`stage-bar__btn ${stage === s.id ? 'active' : ''} ${done[s.id] && stage !== s.id ? 'done' : ''}`}
            // Активный этап: класс `.active` (цвет/фон — макет .dock b[data-cur="1"])
            // + aria-current="step" — это шаг линейного воркфлоу, а не «страница».
            aria-current={stage === s.id ? 'step' : undefined}
            aria-label={`Этап ${s.num}: ${s.label}`}
            data-testid={`stage-bar-${s.id}`}
            onClick={() => onStage(s.id)}
          >
            {s.icon}
            <span>{s.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

export default StageTabBar;

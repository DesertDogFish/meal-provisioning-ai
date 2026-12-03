/**
 * План plans/done/2026-10-31-ux-audit-navigation.md (п.2): явный CTA «Далее» в конце
 * каждого этапа воркфлоу — флоу проходится без ручного поиска следующего шага:
 * ① меню собрано → «К закупке ②»; ② есть позиции → «К списку в магазине ③»;
 * ③ всё взято → «Ввести чеки ④»; ④ чеки введены → «Отчёт и поделиться» (/report).
 * На незаполненном этапе вместо кнопки — короткая подсказка, чего не хватает
 (прозрачность: следующий шаг не спрятан, но и не обманывает готовностью).
 * Статусы — из единой готовности (utils/readiness), дублей состояния нет.
 */
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Share2, CheckCircle2 } from 'lucide-react'; // CheckCircle2 — redesign п.4

import { Button } from './Button';
import type { StageId } from './StageTabBar';

export interface StageNextCtaProps {
  tripId: string;
  stage: StageId;
  /** этап завершён (тот же объект, что у StageTabBar/.seg) */
  done: Record<StageId, boolean>;
  /** смена ?stage= (тот же setActiveTab страницы похода) */
  onStage: (s: StageId) => void;
  /**
   * redesign п.4: мутация утверждения меню ① (POST /trips/{id}/menu-approval).
   * CTA этапа ① до утверждения — кнопка «Утвердить меню» вместо подсказки.
   */
  onApproveMenu?: () => void;
  /**
   * B3 (#9): мутация подтверждения закупки ③
   * (POST /trips/{id}/shopping-approval). Независима от утверждения меню.
   */
  onApproveShopping?: () => void;
  /** B3: закупка уже подтверждена — на этапе ③ кнопка подтверждения не нужна */
  shoppingApproved?: boolean;
}

const NEXT_LABEL: Record<StageId, string> = {
  menu: 'К проверке ②', // redesign п.1
  shopping: 'К списку в магазине ③',
  store: 'Ввести чеки ④',
  checks: 'К отчёту ⑤', // redesign п.5: отчёт — этап ⑤, не отдельная страница
  ready: 'Поделиться итогом', // redesign п.5: CTA на ⑤ скрыт, label — для полноты Record
};

const NEXT_STAGE: Record<StageId, StageId | null> = {
  menu: 'shopping',
  shopping: 'store',
  store: 'checks',
  checks: 'ready', // redesign п.5: финал — этап ⑤ внутри страницы
  ready: null,
};

const HINT: Record<StageId, string> = {
  menu: 'Добавьте приёмы пищи в меню — тогда откроется следующий шаг: проверка ②.',
  shopping: 'Соберите список позиций (нужна хотя бы одна) — тогда откроется список в магазине ③.',
  store: 'Отметьте всё взятое по чеклисту — тогда откроется ввод чеков ④.',
  checks: 'Введите чеки по всем позициям — тогда откроется этап ⑤ «Поход готов» с отчётом.',
  ready: 'Поход готов: отчёт, делёж и печать — на этом экране.',
};

export function StageNextCta({ tripId, stage, done, onStage, onApproveMenu, onApproveShopping, shoppingApproved }: StageNextCtaProps) {
  const navigate = useNavigate();

  // redesign п.4: ① до утверждения меню — заметная кнопка утверждения (мутация),
  // а не подсказка: воркфлоу не двигается дальше без явного «меню утверждено».
  if (stage === 'menu' && !done.menu) {
    return (
      <Button
        variant="primary"
        className="stage-next-cta"
        icon={<CheckCircle2 size={16} />}
        data-testid="stage-next-cta"
        onClick={() => onApproveMenu?.()}
      >
        Утвердить меню
      </Button>
    );
  }

  // B3 (#9): этап ③ готов, но закупка не подтверждена — отдельная кнопка,
  // аналогичная «Утвердить меню». Утверждённое меню НЕ означает согласие с
  // закупкой: позиции проверяются на самом этапе ③.
  // Условие `done.store` обязательно: пока этап не готов, пользователю нужнее
  // подсказка «чего не хватает», а не кнопка подтверждения пустого списка.
  if (stage === 'store' && done.store && !shoppingApproved) {
    return (
      <Button
        variant="primary"
        className="stage-next-cta"
        icon={<CheckCircle2 size={16} />}
        data-testid="stage-shopping-approve-cta"
        onClick={() => onApproveShopping?.()}
      >
        Подтвердить закупку
      </Button>
    );
  }

  if (!done[stage]) {
    return (
      <p className="cap stage-next-hint" style={{ color: 'var(--text-2)' }} data-testid={`stage-next-hint-${stage}`}>
        {HINT[stage]}
      </p>
    );
  }

  // redesign п.5: на ⑤ CTA не нужен — отчёт сам содержит «Поделиться» и «PDF»
  if (stage === 'ready') return null;

  // B4 (#10) «Если закупка не подтверждена, то при нажатии…» — пункт владельца
  // в исходном списке обрезан, а полный текст нигде не сохранился (проверены
  // репозиторий, git-история и все 19 сессий DSH). Поведение восстановлено по
  // смыслу и уже покрыто выше: на этапе ③ С ГОТОВЫМ списком без подтверждённой
  // закупки CTA не ведёт на чеки, а заменяется кнопкой «Подтвердить закупку»
  // (ветка B3 выше, тест `StageNextCta.shopping.test.tsx`). То есть нажатие
  // «ввести чеки» до подтверждения закупки физически невозможно, а после
  // подтверждения переход работает как раньше. Отдельной ветки здесь не нужно.
  const next = NEXT_STAGE[stage];
  return (
    <Button
      variant="primary"
      className="stage-next-cta"
      icon={stage === 'checks' ? <Share2 size={16} /> : <ArrowRight size={16} />}
      data-testid="stage-next-cta"
      onClick={() => {
        if (next) onStage(next);
        else navigate(`/trips/${tripId}/report`);
      }}
    >
      {NEXT_LABEL[stage]}
    </Button>
  );
}

export default StageNextCta;

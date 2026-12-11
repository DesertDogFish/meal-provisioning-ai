/**
 * k1193/k1697: пустые состояния «Разбора» — .panel > .empty из шаблона.
 * Текст зависит от вкладки: «ничего нет» на «Отклонено» и «Связано» значит разное.
 */
const TEXT: Record<string, string> = {
  auto: 'Автоматических предложений пока нет.',
  waiting: 'Новых названий нет — всё разобрано.',
  rejected: 'Отклонённых названий нет.',
  linked: 'Пока ничего не связано.',
  active: 'Новых названий нет — всё разобрано.',
  all: 'Пока ничего не разобрано.',
};

export default function ResolutionEmpty({ mode }: { mode: string }) {
  return (
    <div className="panel" data-testid="resolution-empty">
      <div className="empty">{TEXT[mode] ?? TEXT.waiting}</div>
    </div>
  );
}

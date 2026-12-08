/** k1193: пустые состояния «Разбора» — .panel > .empty из шаблона. */
export default function ResolutionEmpty({ mode }: { mode: 'all' | 'active' }) {
  return (
    <div className="panel" data-testid={mode === 'all' ? 'resolution-empty' : 'resolution-tab-empty'}>
      <div className="empty">
        {mode === 'all'
          ? 'Новых названий нет — всё разобрано.'
          : 'Пока ничего не разобрано.'}
      </div>
    </div>
  );
}

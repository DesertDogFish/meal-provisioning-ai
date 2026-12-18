/* D3 · drawer карточки поверх любого экрана: разметка S3 + переключение табов по data-state.
   Секция «Замеры» добавлена аддитивно: сырая разметка S3 не правится, таб и панель
   дописываются в неё при рендере, а содержимое панели рисует React через портал. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RawScreen } from './RawScreen';
import { usePanel } from './panelStore';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';
import {
  MEASURE_STAGE_LABELS,
  createMeasuresApi,
  formatMinutes,
  stagePercent,
  type Measure,
  type MeasuresApi,
} from '../api/measures';

const MEASURES_TAB = 'measures';

/* новые элементы этого среза: в макете владельца их ещё нет */
const MEASURES_CSS = `
[data-state="measures"] .pane-measures { display: block; }
[data-state="measures"] .drawer-tab[data-tab="measures"] { border-color: var(--accent); color: var(--text); font-weight: 500; }
.measures-anchor { display: contents; }
.card-measures { display: grid; gap: 12px; }
.card-measures-head { display: flex; align-items: center; gap: 8px; }
.card-measures-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
.card-measures-count { min-width: 20px; padding: 0 6px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; font-variant-numeric: tabular-nums; }
.card-measures-reload { margin-left: auto; }
.card-measures-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.card-measure { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
.card-measure.is-open { border-color: var(--accent); }
.card-measure.is-empty { border-style: dashed; }
.card-measure-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.card-measure-agent { font-weight: 600; }
.card-measure-model { color: var(--text-muted); font-size: var(--fs-small); }
.card-measure-total { margin-left: auto; font-variant-numeric: tabular-nums; }
.card-measure-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
.card-measure-chip.is-open { background: var(--accent-soft); color: var(--accent-ink); }
.card-measure-chip.is-empty { background: var(--warning-soft); color: var(--warning-ink); }
.card-measure-stages { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.card-measure-stage { display: grid; grid-template-columns: 64px minmax(0, 1fr) 56px; align-items: center; gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
.card-measure-stage-name { color: var(--text-muted); }
.card-measure-bar { height: 8px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
.card-measure-fill { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.card-measure.is-open .card-measure-fill { background: var(--success); }
.card-measure.is-empty .card-measure-fill { background: var(--text-muted); }
.card-measure-stage-min { color: var(--text-muted); text-align: right; font-variant-numeric: tabular-nums; }
.card-measure-stage-empty { margin: 0; color: var(--text-muted); font-size: var(--fs-small); }
`;

function cardTransform(cardId: string, title: string) {
  return (html: string): string => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('.drawer-id').forEach((el) => { el.textContent = cardId; });
    const heading = doc.querySelector('.drawer-title');
    if (heading) heading.textContent = title;

    const tabs = doc.querySelector('.drawer-tabs');
    if (tabs && !tabs.querySelector('[data-tab="' + MEASURES_TAB + '"]')) {
      const tab = doc.createElement('a');
      tab.className = 'drawer-tab';
      tab.setAttribute('data-tab', MEASURES_TAB);
      tab.setAttribute('href', '?state=' + MEASURES_TAB);
      tab.textContent = 'Замеры';
      tabs.append(tab);
    }
    const body = doc.querySelector('.drawer-body');
    if (body && !body.querySelector('[data-measures-host]')) {
      const pane = doc.createElement('section');
      pane.className = 'drawer-pane pane-measures';
      const host = doc.createElement('div');
      host.setAttribute('data-measures-host', '');
      pane.append(host);
      body.append(pane);
    }
    return doc.body.innerHTML;
  };
}

function MeasureCard({ measure }: { measure: Measure }) {
  const className = 'card-measure' + (measure.open ? ' is-open' : '') + (measure.empty ? ' is-empty' : '');
  return (
    <li className={className}>
      <div className="card-measure-head">
        <span className="card-measure-agent">{measure.agent}</span>
        {measure.model ? <span className="card-measure-model">{measure.model}</span> : null}
        <span className="card-measure-total">{formatMinutes(measure.totalMin)} мин</span>
        {measure.open ? <span className="card-measure-chip is-open">идёт</span> : null}
        {measure.empty ? <span className="card-measure-chip is-empty">пустой (не в калибровке)</span> : null}
      </div>
      {measure.stages.length ? (
        <ul className="card-measure-stages" aria-label={'Этапы замера ' + measure.agent}>
          {measure.stages.map((stage) => (
            <li className="card-measure-stage" key={stage.name} data-stage={stage.name}>
              <span className="card-measure-stage-name">{MEASURE_STAGE_LABELS[stage.name]}</span>
              <span
                className="card-measure-bar"
                role="img"
                aria-label={MEASURE_STAGE_LABELS[stage.name] + ': ' + formatMinutes(stage.min) + ' мин'}
              >
                <span className="card-measure-fill" style={{ width: stagePercent(measure.stages, stage) + '%' }} />
              </span>
              <span className="card-measure-stage-min">{formatMinutes(stage.min)} мин</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-measure-stage-empty">Этапы не записаны.</p>
      )}
    </li>
  );
}

export interface MeasuresSectionProps {
  cardId: string;
  /** Слой данных: по умолчанию мок-транспорт; тест подменяет. */
  api?: MeasuresApi;
}

/** Секция «Замеры»: список замеров карточки с этапами, пустыми и идущими. */
export function MeasuresSection({ cardId, api }: MeasuresSectionProps) {
  const client = useMemo<MeasuresApi>(() => api ?? createMeasuresApi(), [api]);
  const { state, reload } = useAsyncQuery<Measure[]>(
    () => client.list(cardId),
    [client, cardId],
    { emptyWhen: (measures) => measures.length === 0 },
  );
  const count = state.status === 'ready' ? state.data.length : state.status === 'empty' ? 0 : '…';

  return (
    <section className="card-measures" aria-label="Замеры">
      <div className="card-measures-head">
        <h2 className="card-measures-title">Замеры</h2>
        <span className="card-measures-count">{count}</span>
        <button className="btn btn-secondary btn-sm card-measures-reload" type="button" onClick={reload}>
          <i className="i i-refresh" aria-hidden="true" />Обновить
        </button>
      </div>
      <StateView
        state={state}
        onRetry={reload}
        skeleton="list"
        empty={{ title: 'Замеров нет', text: 'По карточке ещё не было замеров - секция заполнится после первой итерации.' }}
      >
        {(measures) => (
          <ul className="card-measures-list" aria-label="Список замеров">
            {measures.map((measure, index) => (
              <MeasureCard key={measure.agent + ':' + measure.totalMin + ':' + index} measure={measure} />
            ))}
          </ul>
        )}
      </StateView>
    </section>
  );
}

export interface CardDrawerProps {
  measuresApi?: MeasuresApi;
}

export function CardDrawer({ measuresApi }: CardDrawerProps = {}) {
  const { state, closeCard } = usePanel();
  const card = state.cards.find((c) => c.id === state.drawerCardId);
  const cardId = card?.id ?? '';
  const cardTitle = card?.title ?? '';
  const transform = useMemo(() => cardTransform(cardId, cardTitle), [cardId, cardTitle]);
  const measuresClient = useMemo<MeasuresApi>(() => measuresApi ?? createMeasuresApi(), [measuresApi]);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [measuresHost, setMeasuresHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMeasuresHost(anchorRef.current?.querySelector<HTMLElement>('[data-measures-host]') ?? null);
  }, [cardId, transform]);

  useEffect(() => {
    if (!card) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCard();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [card, closeCard]);

  if (!card) return null;

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={closeCard} />
      <div className="measures-anchor" ref={anchorRef}>
        <RawScreen
          screenKey="03-card-drawer"
          state="description"
          className="drawer-host"
          transform={transform}
          interceptHref={(href) => {
            if (href.startsWith('/02-board')) {
              closeCard();
              return true;
            }
            return false;
          }}
        />
      </div>
      {measuresHost ? createPortal(<MeasuresSection cardId={cardId} api={measuresClient} />, measuresHost) : null}
      <style>{MEASURES_CSS}</style>
    </>
  );
}

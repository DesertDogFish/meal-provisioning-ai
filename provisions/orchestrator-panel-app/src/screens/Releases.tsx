/* Релизы: список релизов (версия, статус, карточек, даты), выбор релиза и его
   карточки, KPI «всего / опубликовано / карточек в текущем». Данные идут через
   ReleasesApi (src/api/releases): мок-бэкенд по умолчанию, настоящий транспорт
   подключается заменой аргумента. Сырые экраны владельца не переписываются: экран
   добавляет свои элементы поверх стилей 04-metrics. */
import { useMemo, useRef, useState } from 'react';
import { RawStyle } from '../components/RawStyle';
import { ReleaseDrawer, ReleaseStatusChip } from '../components/ReleaseDrawer';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';
import {
  columnLabel,
  createReleasesApi,
  currentRelease,
  formatReleaseDate,
  releasesKpi,
  type Release,
  type ReleaseCard,
  type ReleasesApi,
  type ReleasesKpi,
  type ReleasesPage,
} from '../api/releases';

/* новые элементы этого среза: у макета владельца их ещё нет */
const RELEASES_CSS = `
.release-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.release-layout { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 14px; align-items: start; }
@media (max-width: 1100px) { .release-layout { grid-template-columns: minmax(0, 1fr); } }
.release-scroll { max-height: 360px; }
.release-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
.release-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
.release-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; white-space: nowrap; }
.release-table tbody tr:last-child td { border-bottom: 0; }
.release-table tbody tr { cursor: pointer; }
.release-table tbody tr:hover td { background: var(--surface-2); }
.release-table tbody tr.is-selected td { background: var(--accent-soft); }
.release-row { display: flex; align-items: baseline; gap: 8px; max-width: 260px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.release-row:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
.release-version { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
.release-id { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
.release-num { font-variant-numeric: tabular-nums; }
.release-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.release-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
.release-status.is-planned { background: var(--surface-2); color: var(--text-muted); }
.release-status.is-in_progress { background: var(--accent-soft); color: var(--accent-ink); }
.release-status.is-published { background: var(--success-soft); color: var(--success-ink); }
.release-status.is-archived { background: var(--warning-soft); color: var(--warning-ink); }
.release-panel { min-width: 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
.release-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.release-panel-head h2 { margin: 0; font-size: var(--fs-h3); line-height: var(--lh-h3); }
.release-panel-sub { margin: 4px 0 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.release-cards-scroll { max-height: 300px; }
.release-cards-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
.release-cards-table th { padding: 6px 8px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
.release-cards-table td { padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
.release-cards-table tbody tr:last-child td { border-bottom: 0; }
.release-card-title { overflow-wrap: anywhere; }
.release-column { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
`;

function KpiStrip({ kpi, current }: { kpi: ReleasesKpi; current: Release | null }) {
  return (
    <div className="kpi-grid release-kpi" role="group" aria-label="Сводка релизов">
      <article className="kpi">
        <span className="kpi-label">всего релизов</span>
        <span className="kpi-value">{kpi.total}</span>
        <span className="kpi-foot">в списке</span>
      </article>
      <article className="kpi">
        <span className="kpi-label">опубликовано</span>
        <span className="kpi-value">{kpi.published}</span>
        <span className="kpi-foot">статус published</span>
      </article>
      <article className="kpi">
        <span className="kpi-label">карточек в текущем</span>
        <span className="kpi-value">{kpi.cards}</span>
        <span className="kpi-foot">{current ? current.version + ' · ' + current.id : 'релиз не выбран'}</span>
      </article>
    </div>
  );
}

function ReleaseTable({ releases, selectedId, onOpen }: { releases: Release[]; selectedId: string | null; onOpen: (release: Release, trigger: HTMLButtonElement | null) => void }) {
  return (
    <div className="table-scroll release-scroll">
      <table className="release-table" aria-label="Релизы">
        <thead>
          <tr>
            <th scope="col">версия</th>
            <th scope="col">статус</th>
            <th scope="col">карточек</th>
            <th scope="col">начат</th>
            <th scope="col">опубликован</th>
          </tr>
        </thead>
        <tbody>
          {releases.map((release) => (
            <tr
              key={release.id}
              className={release.id === selectedId ? 'is-selected' : undefined}
              onClick={(event) => onOpen(release, event.currentTarget.querySelector<HTMLButtonElement>('.release-row'))}
            >
              <td>
                <button
                  className="release-row"
                  type="button"
                  aria-pressed={release.id === selectedId}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(release, event.currentTarget);
                  }}
                >
                  <span className="release-version mono">{release.version}</span>
                  <span className="release-id">{release.id}</span>
                </button>
              </td>
              <td><ReleaseStatusChip status={release.status} /></td>
              <td className="release-num">{release.cardCount}</td>
              <td><time dateTime={release.startedAt ?? undefined}>{formatReleaseDate(release.startedAt)}</time></td>
              <td><time dateTime={release.publishedAt ?? undefined}>{formatReleaseDate(release.publishedAt)}</time></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReleaseCardsPanel({ release, cards }: { release: Release | null; cards: ReleaseCard[] }) {
  if (!release) {
    return (
      <aside className="release-panel" aria-label="Карточки релиза">
        <p className="feed-hint">Выбери релиз, чтобы увидеть его карточки.</p>
      </aside>
    );
  }
  return (
    <aside className="release-panel" aria-label="Карточки релиза">
      <div className="release-panel-head">
        <h2>Карточки релиза {release.version}</h2>
        <ReleaseStatusChip status={release.status} />
      </div>
      <p className="release-panel-sub">
        {release.id} · начат {formatReleaseDate(release.startedAt)} · опубликован {formatReleaseDate(release.publishedAt)}
      </p>
      {cards.length ? (
        <div className="table-scroll release-cards-scroll">
          <table className="release-cards-table" aria-label={'Карточки релиза ' + release.version}>
            <thead>
              <tr>
                <th scope="col">карточка</th>
                <th scope="col">название</th>
                <th scope="col">колонка</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((card) => (
                <tr key={card.cardId}>
                  <td className="mono">{card.cardId}</td>
                  <td className="release-card-title">{card.title || 'Без названия'}</td>
                  <td><span className="release-column">{columnLabel(card.column)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="feed-hint" role="status">В релизе нет карточек.</p>
      )}
    </aside>
  );
}

export interface ReleasesProps {
  api?: ReleasesApi;
}

export function Releases({ api }: ReleasesProps = {}) {
  const client = useMemo<ReleasesApi>(() => api ?? createReleasesApi(), [api]);
  const { state, reload } = useAsyncQuery<ReleasesPage>(
    () => client.list(),
    [client],
    { emptyWhen: (page) => page.releases.length === 0 },
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ release: Release; cards: ReleaseCard[] } | null>(null);
  const releaseTrigger = useRef<HTMLButtonElement | null>(null);
  const countLabel = state.status === 'ready'
    ? state.data.releases.length + ' релизов'
    : state.status === 'empty' ? '0 релизов' : '…';

  function openReleaseDrawer(release: Release, cards: ReleaseCard[], trigger: HTMLButtonElement | null) {
    releaseTrigger.current = trigger;
    setSelected(release.id);
    setDrawer({ release, cards });
  }

  function closeReleaseDrawer() {
    setDrawer(null);
    releaseTrigger.current?.focus();
  }

  return (
    <section className="surface-panel" aria-label="Релизы">
      <RawStyle screenKey="04-metrics" />
      <style>{RELEASES_CSS}</style>
      <div className="dash">
        <div className="dash-head">
          <div>
            <h1>Релизы</h1>
            <p className="dash-sub">список релизов и карточки релиза · {countLabel}</p>
          </div>
          <button className="btn btn-secondary btn-sm" type="button" onClick={reload}>
            <i className="i i-refresh" aria-hidden="true" />Обновить
          </button>
        </div>

        <StateView
          state={state}
          onRetry={reload}
          skeleton="table"
          empty={{ title: 'Релизов нет', text: 'Релиз появится, когда оркестратор его создаст.' }}
        >
          {(page) => {
            const current = currentRelease(page.releases, selected);
            const cards = current ? page.cards[current.id] : [];
            return (
              <>
                <KpiStrip kpi={releasesKpi(page.releases, page.cards, current?.id ?? null)} current={current} />
                <div className="release-layout">
                  <ReleaseTable
                    releases={page.releases}
                    selectedId={current?.id ?? null}
                    onOpen={(release, trigger) => openReleaseDrawer(release, page.cards[release.id] ?? [], trigger)}
                  />
                  <ReleaseCardsPanel release={current} cards={cards} />
                </div>
              </>
            );
          }}
        </StateView>
      </div>
      {drawer ? <ReleaseDrawer release={drawer.release} cards={drawer.cards} onClose={closeReleaseDrawer} /> : null}
    </section>
  );
}

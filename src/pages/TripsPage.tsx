import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';

import { useToast } from '../components/ToastProvider';
import { TripForm, type TripFormData } from '../components/TripForm';

import TripFormSheet from './mobile/TripFormSheet';

import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7): красивые подтверждения
import PageHero from '../components/PageHero'; // BUG-002: hero-шапка страницы
import { useIsMobile } from '../components/FilterSheet';
import { api } from '../api/client';
import type { Trip, TripDay } from '../types/tripDetail'; // cleanup-п.9: общий тип (включая progress, п.8)
import { pluralize } from '../utils/pluralize'; // ревизия скриншотов 29.10: «4 дней» → «4 дня»
// UX-осмотр 31.10 (п.1): счётчики «N приёмов пищи»/«N дней» — единый источник формы слова
import { mealsCountLabel, daysCountLabel } from '../utils/text';
import { formatRub, formatDateRange } from '../utils/format';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../components/AuthProvider'; // cleanup-п.7: без своего /auth/me
import PageLoader from '../components/PageLoader';
import '../styles/m-trips.css'; // k1221: мобильная ветка списка походов (m-trips.html)
import { cacheTrips, cachedTripsAt, readCachedTrips } from '../offline/tripCache';
import { ScreenStateView } from '../components/ScreenStateViews';
import { useOffline } from '../hooks/useOffline';

import { STAGE_META, buildProgressMap, hydrateBoughtBounded, type TripProgress } from './tripsProgress'; // k1687 (R8)
// cleanup-п.9: вместо локальных интерфейсов — общие типы (types/tripDetail)

// k1687 (R8): прогресс карточек и гидрация «взято» вынесены в tripsProgress.


export default function TripsPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isMobile = useIsMobile();
  const [mQuery, setMQuery] = useState('');
  const [mFilter, setMFilter] = useState<'all' | 'active' | 'ready' | 'past'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const { user: currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [progress, setProgress] = useState<Record<string, TripProgress>>({});

  const loadData = useCallback(async () => {
    const cachedAtStart = readCachedTrips();
    if (cachedAtStart.length > 0) {
      setTrips(cachedAtStart);
      setProgress(buildProgressMap(cachedAtStart));
      setLoading(false);
      setCachedAt(cachedTripsAt());
    }
    try {
      setLoading(cachedAtStart.length === 0);
      setError(null);
      const tripsData = await api.get<Trip[]>('/trips');
      if (!aliveRef.current) return;
      setTrips(tripsData);
      cacheTrips(tripsData);
      setCachedAt(null);
      setProgress(buildProgressMap(tripsData));
      void hydrateBoughtBounded(tripsData.map(t => String(t.id))).then(() => {
        if (aliveRef.current) setProgress(buildProgressMap(tripsData));
      });
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      console.error('Failed to load trips:', err);
      const cached = readCachedTrips();
      if (cached.length > 0) {
        setTrips(cached);
        setProgress(buildProgressMap(cached));
        setError(null);
        setCachedAt(cachedTripsAt());
        return;
      }
      setTrips([]);
      setProgress({});
      setError('Не удалось загрузить данные');
      showError(e?.detail || 'Не удалось загрузить список походов');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    loadData();
    return () => { aliveRef.current = false; };
  }, [loadData]);


  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get('edit');
    if (!id) return;
    const target = trips.find((tr) => String(tr.id) === String(id));
    if (!target) return;
    setEditingTrip(target);
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  }, [searchParams, trips, setSearchParams]);

  const myTrips = trips.some(t => t.userId != null)
    ? trips.filter(t => String(t.userId) === String(currentUser?.id))
    : trips;

  const handleCreate = async (formData: TripFormData) => {
    try {
      const created = await api.post<{ id?: string | number }>('/trips', {
        name: formData.name,
        startDate: formData.startDate,
        endDate: formData.endDate,
        defaultPeople: formData.defaultPeople,
        notes: formData.notes || undefined,
        kind: formData.kind
      });
      setShowCreate(false);
      const newId = created?.id != null ? String(created.id) : null;
      if (newId) {
        showSuccess('Поход создан — добавьте первый приём пищи');
        navigate(`/trips/${newId}?stage=menu`);
        return;
      }
      showSuccess('Поход успешно создан');
      await loadData();
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      showError(e.detail || 'Ошибка создания похода');
    }
  };

  const handleUpdate = async (formData: TripFormData) => {
    const trip = editingTrip;
    if (!trip) return;
    const datesChanged =
      formData.startDate !== trip.startDate || formData.endDate !== trip.endDate;
    if (datesChanged) {
      const lostDays = (trip.days ?? []).filter(
        (d: TripDay) => d.dayDate < formData.startDate || d.dayDate > formData.endDate);
      const lostMeals = lostDays.reduce((acc: number, d: TripDay) => acc + (d.meals?.length ?? 0), 0);
      if (lostDays.length > 0) {
        const ok = await confirm({
          title: 'Даты меняются — часть плана будет стёрта',
          tone: 'warning',
          confirmLabel: 'Да, изменить даты',
          message: (
            <>
              Из похода уйдут {lostDays.length} дн. ({lostDays.map((d: TripDay) =>
                new Date(d.dayDate).toLocaleDateString('ru-RU')).join(', ')}).
              {lostMeals > 0 && <> Вместе с ними удалятся <b>{mealsCountLabel(lostMeals)}</b>, их правки состава и позиции этих дней.</>}
              <br />Остальные дни сохранятся без изменений.
            </>
          ),
        });
        if (!ok) return;
      }
    }
    try {
      await api.put(`/trips/${trip.id}`, {
        name: formData.name,
        startDate: formData.startDate,
        endDate: formData.endDate,
        defaultPeople: formData.defaultPeople,
        notes: formData.notes || undefined,
      });
      setEditingTrip(null);
      showSuccess('Поход обновлён');
      await loadData();
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      showError(e?.detail || e?.error?.detail || 'Не удалось обновить поход');
    }
  };

  const _handleDelete = async (trip: Trip) => {
    const daysCount = trip.days?.length ?? 0;
    const mealsCount = (trip.days ?? []).reduce((acc: number, d: TripDay) => acc + (d.meals?.length ?? 0), 0);
    const ok = await confirm({
      title: `Удалить поход «${trip.name}»?`,
      confirmLabel: 'Удалить поход',
      message: (
        <>
          Поход будет удалён безвозвратно вместе со всем содержимым:
          {daysCount > 0 && <> {daysCountLabel(daysCount, { short: true })}, <b>{mealsCountLabel(mealsCount)}</b>,</>} правки состава,
          чеки, ручные позиции и отметки чеклиста.
        </>
      ),
    });
    if (!ok) return;
    try {
      await api.del(`/trips/${trip.id}`);
      showSuccess('Поход удалён');
      await loadData();
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      showError(e.detail || 'Ошибка удаления похода');
    }
  };

  const { online } = useOffline();
  if (loading) {
    return (
      <div className="space-y-6">
        {isMobile ? <PageHero title="Походы" /> : (
          <div className="page-head"><div><h1>Походы</h1><div className="head-sub">Загрузка…</div></div></div>
        )}
        <PageLoader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <ScreenStateView
          error={error}
          errorText={typeof error === 'string' ? error : undefined}
          onRetry={() => void loadData()}
        />
      </div>
    );
  }

  const tripsList = myTrips.length === 0 ? (
        <EmptyState
          title="Походов нет"
          hint="Создайте первый поход"
          ctaLabel="Создать поход"
          onCta={() => setShowCreate(true)}
          testId="trips-empty"
        />
      ) : (
        <div className={isMobile ? 'view' : 'cards'}>
          {myTrips.filter((trip) => {
            if (mQuery.trim() && !trip.name.toLowerCase().includes(mQuery.trim().toLowerCase())) return false;
            const pr = progress[trip.id];
            const today = new Date(); today.setHours(0, 0, 0, 0);
            const past = new Date(trip.endDate) < today;
            if (mFilter === 'ready') return Boolean(pr?.ready);
            if (mFilter === 'past') return past;
            if (mFilter === 'active') return !past && !pr?.ready;
            return true;
          }).map(trip => {
            const p = progress[trip.id];
            const daysCount = trip.days?.length || 0;
            const today = new Date(); today.setHours(0, 0, 0, 0);
            const past = new Date(trip.endDate) < today;
            const live = !past && new Date(trip.startDate) <= new Date();
            const state = p?.ready ? 'ready' : past ? 'past' : live ? 'live' : 'draft';
            const label = state === 'ready' ? 'Готов к походу' : state === 'past' ? 'Завершён' : state === 'live' ? 'Идёт сейчас' : 'Запланирован';
            const badge = `badge ${state === 'ready' ? 'ok' : state === 'live' ? 'live' : ''}`;
            const dates = formatDateRange(trip.startDate, trip.endDate);
            const stMeta = STAGE_META[p?.stage ?? 'menu'] ?? { num: 1, label: 'Меню' };
            if (isMobile) {
              return (
                <a key={trip.id} className="card" href={`/trips/${trip.id}`} data-testid={`trip-card-${trip.id}`}
                   onClick={(e) => { e.preventDefault(); navigate(`/trips/${trip.id}`); }}>
                  <div className="card-h">
                    <div><div className="card-title">{trip.name}</div><div className="card-sub">{dates} · {trip.defaultPeople} чел</div></div>
                    <span className={badge}>{label}</span>
                  </div>
                  <div className="row" data-testid={`trip-progress-${trip.id}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span className="row-meta">{daysCount} {pluralize(daysCount, ['день', 'дня', 'дней'])} · {p?.meals ?? 0} {pluralize(p?.meals ?? 0, ['блюдо', 'блюда', 'блюд'])}</span>
                      <span className="row-val">{p && p.totalCost ? `≈ ${formatRub(p.totalCost)}` : '—'}</span>
                    </div>
                    {p && p.checklistTotal > 0 ? (
                      <>
                        <span className="bar"><span style={{ width: `${Math.min(100, Math.round((p.fill ?? 0) * 100))}%` }} /></span>
                        <div className="row-meta" data-testid={`trip-stage-${trip.id}`}>
                          Этап {stMeta.num} из 5 · {stMeta.label} · куплено {p.bought} из {p.checklistTotal}
                        </div>
                      </>
                    ) : <div className="row-meta">меню не собрано</div>}
                  </div>
                </a>
              );
            }
            return (
              <article key={trip.id} className="trip-card" role="button" tabIndex={0} data-testid={`trip-card-${trip.id}`}
                       onClick={() => navigate(`/trips/${trip.id}`)}
                       onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate(`/trips/${trip.id}`); }}>
                <div className="trip-card-top">
                  <h2 className="trip-name">{trip.name}</h2>
                  <div className="trip-meta">{dates} · {trip.defaultPeople} чел</div>
                </div>
                <div className="trip-body" data-testid={`trip-progress-${trip.id}`}>
                  <div className="trip-stats">
                    <div className="trip-stat">Дней<b>{daysCount}</b></div>
                    <div className="trip-stat">Блюд<b>{p?.meals ?? 0}</b></div>
                    <div className="trip-stat">Продуктов<b>{p?.checklistTotal ?? 0}</b></div>
                    <div className="trip-stat">Закупка<b>{p ? formatRub(p.totalCost) : '—'}</b></div>
                  </div>
                  {p && p.checklistTotal > 0 ? (
                    <>
                      <span className="bar"><span style={{ width: `${Math.min(100, Math.round((p.fill ?? 0) * 100))}%` }} /></span>
                      <div className="trip-meta">Куплено {p.bought} из {p.checklistTotal}</div>
                    </>
                  ) : <div className="trip-meta">Меню пока не собрано</div>}
                </div>
                <div className="trip-foot">
                  <span className={badge}>{label}</span>
                  <span className="trip-meta" style={{ fontSize: 13 }}>Открыть →</span>
                </div>
              </article>
            );
          })}
        </div>
      );

  return (
    <div className="space-y-6">
      <ScreenStateView offline={!online} />
      {cachedAt != null && (
        <div className="row-meta" data-testid="trips-cache-note" style={{ padding: '0 16px' }}>
          Показан кэш от {new Date(cachedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} — обновится при связи
        </div>
      )}
      {isMobile ? (
        <div className="phone">
          <div className="topbar" data-testid="m-trips-head">
            <h1>Походы</h1>
            <button type="button" className="icon-btn primary" onClick={() => setShowCreate(true)} aria-label="Новый поход">
              <Plus size={18} aria-hidden />
            </button>
          </div>
          <div className="searchbar">
            <div className="search-wrap">
              <Search size={16} aria-hidden />
              <input className="inp" value={mQuery} aria-label="Найти поход" placeholder="Найти поход…" onChange={(e) => setMQuery(e.target.value)} />
            </div>
          </div>
          <div style={{ padding: '4px 12px 10px' }}>
            <div className="seg" role="tablist" aria-label="Фильтр походов">
              {([['all', 'Все'], ['active', 'Активные'], ['ready', 'Готовые'], ['past', 'Прошлые']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mFilter === id} onClick={() => setMFilter(id)}>{label}</button>
              ))}
            </div>
          </div>
          {tripsList}
        </div>
      ) : (
        <>
          <div className="page-head" data-testid="page-head">
            <div>
              <h1>Походы</h1>
              <div className="head-sub">
                {myTrips.length} {pluralize(myTrips.length, ['поход', 'похода', 'походов'])}
                {' · '}активных {myTrips.filter(t => !progress[t.id]?.ready && new Date(t.endDate).getTime() >= Date.now()).length}
                {' · '}готовых {myTrips.filter(t => progress[t.id]?.ready).length}
                {' · '}прошедших {myTrips.filter(t => new Date(t.endDate).getTime() < Date.now()).length}
              </div>
            </div>
            <div className="head-actions">
              <Button variant="primary" onClick={() => setShowCreate(true)}>Новый поход</Button>
            </div>
          </div>
          <div className="toolbar">
            <input className="search" style={{ borderRadius: 10, background: 'var(--bg-1)' }} value={mQuery} aria-label="Найти поход по названию" placeholder="Найти поход по названию…" onChange={(e) => setMQuery(e.target.value)}
                   />
            <div className="seg" role="tablist" aria-label="Фильтр походов">
              {([['all', 'Все'], ['active', 'Активные'], ['ready', 'Готовые'], ['past', 'Прошлые']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mFilter === id}
                        onClick={() => setMFilter(id)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="section-label">Мои походы</div>
          {tripsList}
        </>
      )}

      {showCreate && (isMobile ? (
        <TripFormSheet onSubmit={handleCreate} onCancel={() => setShowCreate(false)} />
      ) : (
        <TripForm
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
        />
      ))}

      {editingTrip && (isMobile ? (
        <TripFormSheet
          title="Редактирование похода"
          submitLabel="Сохранить"
          initial={{
            name: editingTrip.name,
            startDate: editingTrip.startDate,
            endDate: editingTrip.endDate,
            defaultPeople: editingTrip.defaultPeople,
            notes: editingTrip.notes ?? '',
          }}
          onSubmit={handleUpdate}
          onCancel={() => setEditingTrip(null)}
        />
      ) : (
        <TripForm
          title="Редактирование похода"
          submitLabel="Сохранить"
          initial={{
            name: editingTrip.name,
            startDate: editingTrip.startDate,
            endDate: editingTrip.endDate,
            defaultPeople: editingTrip.defaultPeople,
            notes: editingTrip.notes ?? '',
          }}
          onSubmit={handleUpdate}
          onCancel={() => setEditingTrip(null)}
        />
      ))}

      {confirmDialog}
    </div>
  );
}

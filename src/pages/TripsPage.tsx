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
import { loadBought, refreshBoughtFromServer, BOUGHT_SYNC_SOFT_TIMEOUT_MS } from '../utils/tripStaging';
import { tripReadiness, earliestOpenStage, workflowProgress, workflowProgressFill } from '../utils/readiness';
import type { Trip, TripDay } from '../types/tripDetail'; // cleanup-п.9: общий тип (включая progress, п.8)
import { STAGES, type StageId } from '../components/StageTabBar';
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
// cleanup-п.9: вместо локальных интерфейсов — общие типы (types/tripDetail)

/**
 * cleanup-п.8: список походов без N+1 — прогресс карточек приходит В ОТВЕТЕ
 * списка (один запрос GET /trips), клиент лишь накладывает отметки «взято» и
 * уточняет shopping → store. Готовность — та же utils/readiness, что на
 * странице похода.
 *
 * KB-15: отметки «взято» теперь серверные; локальный стейдж — только кэш
 * (см. loadData: гидрация параллельно после отрисовки списка).
 */
/**
 * KB-15: сколько гидраций «взято» держим в полёте одновременно. Список может
 * содержать десятки походов — выпускать все GET сразу значит упираться в
 * браузерный лимит соединений и душить сам список (GET /trips идёт первым, но
 * дальше вкладки/модалки конкурируют за те же сокеты).
 */
const BOUGHT_HYDRATE_CONCURRENCY = 4;

/**
 * Гидрация отметок «взято» с ограниченной параллельностью (≤4): те же
 * BOUGHT_SYNC_SOFT_TIMEOUT_MS на каждый поход, без новых сетевых вызовов —
 * по одному лёгкому GET /trips/:id/checklist-bought на показанный поход.
 */
async function hydrateBoughtBounded(tripIds: string[]): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tripIds.length) {
      const tripId = tripIds[next++];
      await refreshBoughtFromServer(tripId, { timeoutMs: BOUGHT_SYNC_SOFT_TIMEOUT_MS }).catch(() => null);
    }
  };
  const workers = Math.min(BOUGHT_HYDRATE_CONCURRENCY, tripIds.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
}

/**
 * Владелец 10.12.2026: полоса карточки — ПРО ВОРКФЛОУ (5 этапов), поэтому
 * подпись «куплено N %» врала (полоса — не доля закупки). Подпись мобильной
 * карточки: текущий этап + «куплено B из T» (факты из того же progress-объекта,
 * как на десктопной карточке). Числа берутся из STAGES — один источник с баром.
 */
const STAGE_META: Record<string, { num: number; label: string }> = Object.fromEntries(
  STAGES.map((s) => [s.id, { num: s.num, label: s.label }]),
);

function buildProgressMap(tripsData: Trip[]): Record<string, TripProgress> {
  const next: Record<string, TripProgress> = {};
  for (const trip of tripsData) {
    const p = trip.progress;
    if (!p) continue; // best effort: карточка без строки этапа (как при ошибке расчёта раньше)
    const bought = loadBought(trip.id).size;
    const checklistTotal = p.checklistTotal ?? 0;
    const facts = p.facts ?? 0;
    const factsTotal = p.factsTotal ?? checklistTotal;
    const meals = p.meals ?? (trip.days?.reduce((a: number, d: TripDay) => a + (d.meals?.length || 0), 0) || 0);
    const rfacts = {
      mealsCount: meals, checklistTotal, boughtCount: bought, factCount: facts, checksTotal: factsTotal,
      // k1647: ручного утверждения в готовности нет — переход ставит флаг сам.
    };
    const readiness = tripReadiness(rfacts);
    // bugs-trip-list п.3: этап — по самой ранней незакрытой части воркфлоу
    // (utils/readiness, единый источник), а не «по нарастающей»: введённые чеки
    // при незакрытой закупке/магазине больше не рисуют заполненную полосу.
    const stage: StageId = earliestOpenStage(readiness, { checklistTotal });
    let done: number;
    let total: number;
    if (stage === 'menu') {
      // transparency-п.6: знаменатель «days×3» (норма «3 приёма в день») —
      // выдуманный: у этапа ① нет реального знаменателя. Готовность ① = «меню
      // собрано» (≥1 приём, как в utils/readiness); карточка показывает
      // «N приёмов» БЕЗ процентной полосы (полоса — только у ②③④).
      done = meals; total = 0;
    } else if (stage === 'shopping') {
      done = 0; total = 0;
    } else if (stage === 'store') {
      done = bought; total = checklistTotal;
    } else {
      done = facts; total = factsTotal;
    }
    next[trip.id] = {
      stage,
      ready: readiness.ready,
      // redesign п.4: полоса = 5 равных сегментов (единый источник readiness)
      fill: workflowProgressFill(workflowProgress(readiness, rfacts)),
      done, total,
      totalCost: p.totalCost ?? 0,
      costPerPerson: p.costPerPerson ?? 0,
      meals, bought, checklistTotal, facts,
    };
  }
  return next;
}

/**
 * Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 4): карточка похода
 * в списке — ЦЕЛИКОМ тап (открывает поход на текущем этапе), правка и удаление —
 * в kebab-меню (случайное удаление исключено); на карточке — строка прогресса
 * «этап · взято N/M · сумма» из единой готовности (utils/readiness через
 * deriveTripView — те же цифры, что на странице похода, дублей расчёта нет).
 */
interface TripProgress {
  stage: StageId;
  ready: boolean;
  /** redesign п.4: заполненность полосы воркфлоу (0..1, 5 равных сегментов) */
  fill: number;
  /** числитель прогресса этапа (взято / приёмы / чеки) */
  done: number;
  /** знаменатель прогресса этапа */
  total: number;
  totalCost: number;
  costPerPerson: number;
  meals: number;
  bought: number;
  checklistTotal: number;
  facts: number;
}


export default function TripsPage() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isMobile = useIsMobile();
  const [mQuery, setMQuery] = useState('');
  const [mFilter, setMFilter] = useState<'all' | 'active' | 'ready' | 'past'>('all');
  const [showCreate, setShowCreate] = useState(false);
  // U36 (список 26.10): карандаш открывает редактирование похода (имя/описание/даты/люди)
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const { user: currentUser } = useAuth(); // cleanup-п.7: один /auth/me на сессию
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Когда сохранён показанный кэш: список из памяти честно помечается датой (аудит п.7). */
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  // подзадача 4: прогресс этапа по каждой карточке (best effort, без блокировки списка)
  const [progress, setProgress] = useState<Record<string, TripProgress>>({});

  const loadData = useCallback(async () => {
    // k543: экран «Походы» показывает локальную копию СРАЗУ, не дожидаясь сети.
    // Раньше кэш читался только в catch: при медленной/пропадающей сети человек
    // видел спиннер и «Не удалось загрузить данные», хотя список уже лежал в
    // localStorage (владелец: «что-то грузит, а грузить нечего»). Свежий ответ
    // сервера придёт позже и заменит копию — это не блокировка экрана.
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
      // cleanup-п.7/п.8: список — ОДИН запрос; пользователь уже в AuthContext
      const tripsData = await api.get<Trip[]>('/trips');
      if (!aliveRef.current) return;
      setTrips(tripsData);
      cacheTrips(tripsData);
      setCachedAt(null);
      // cleanup-п.8: прогресс — из того же ответа (без отдельных запросов на поход)
      setProgress(buildProgressMap(tripsData));
      // KB-15: «взято» — серверный источник истины, а на новом устройстве LS
      // пуст (0 отметок). Гидратируем отметки показываемых походов (не больше
      // 4 GET одновременно) и пересчитываем счётчики, когда всё уляжется.
      // Список при этом уже отрисован и НЕ ждёт сеть: refresh гасит
      // ошибки/таймауты внутри, до завершения карточки живут на локальном кэше.
      void hydrateBoughtBounded(tripsData.map(t => String(t.id))).then(() => {
        if (aliveRef.current) setProgress(buildProgressMap(tripsData));
      });
    } catch (err) {
      const e = err as { detail?: string; error?: { detail?: string } };
      console.error('Failed to load trips:', err);
      // Фикс 04.12.2026 (офлайн на устройстве): без сети список походов не
      // читался ниоткуда и экран показывал «Не удалось загрузить данные».
      // Теперь при ошибке показываем локальную копию — офлайн это штатный режим.
      const cached = readCachedTrips();
      if (cached.length > 0) {
        setTrips(cached);
        setProgress(buildProgressMap(cached));
        setError(null);
        setCachedAt(cachedTripsAt());
        return;
      }
      // ЗАДАЧА 3: тост + сброс устаревшего списка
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


  // Deep-link из kebab похода: /trips?edit=<id> открывает форму редактирования
  // (в макете #menu пункт «Редактировать поход» открывает её сразу).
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

  // FIX: TripResponse бэкенда (/api/v1/trips) уже отфильтрован по текущему
  // пользователю и НЕ содержит поля userId — из-за строгого сравнения
  // undefined !== id список всегда оказывался пустым. Фильтруем только
  // когда userId реально присутствует в ответе (mock-режим).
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
        // k1672: undefined JSON отбрасывает - обычный поход остаётся HIKE
        kind: formData.kind
      });
      setShowCreate(false);
      // navigation-п.9: воркфлоу не обрывается — после создания сразу открываем
      // этап ① нового похода (id есть и в real TripResponse, и в mock-паритете).
      // Фолбэк (ответ без id) — прежнее поведение: список с обновлением.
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

  /** U36: сохранение правок похода. Смена дат стирает план по дням — спрашиваем
   * подтверждение с перечислением того, что будет потеряно (и всё равно даём
   * возможность удалить эти данные — «что поделать»). */
  const handleUpdate = async (formData: TripFormData) => {
    const trip = editingTrip;
    if (!trip) return;
    const datesChanged =
      formData.startDate !== trip.startDate || formData.endDate !== trip.endDate;
    if (datesChanged) {
      // Fix-2 (п.1) + Fix-6 (п.7): стираются данные ТОЛЬКО дней, уходящих за новые
      // границы; предупреждение — брендовым диалогом с перечнем потерь.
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
    // Fix-6 (п.7): важное удаление — красивое предупреждение с последствиями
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

  // k1699: офлайн-состояние экрана - баннер над работающим контентом.
  const { online } = useOffline();
  if (loading) {
    return (
      <div className="space-y-6">
        {isMobile ? <PageHero title="Походы" /> : (
          <div className="page-head"><div><h1>Походы</h1><div className="head-sub">Загрузка…</div></div></div>
        )}
        {/* Fix-10 (п.4): брендовый лоаджер вместо «Загрузка…» */}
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
            // подпись полосы: этап воркфлоу, а не «процент закупки» (см. STAGE_META)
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

      {/* k1237: на мобильном создание — нижний лист по макету (#ov) */}
      {showCreate && (isMobile ? (
        <TripFormSheet onSubmit={handleCreate} onCancel={() => setShowCreate(false)} />
      ) : (
        <TripForm
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
        />
      ))}

      {/* U36: Edit modal — имя, описание, даты и люди; смена дат — через предупреждение */}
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

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {confirmDialog}
    </div>
  );
}

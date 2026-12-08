import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Mountain, Trash2, Edit2, FileDown } from 'lucide-react';

import { useToast } from '../components/ToastProvider';
import { TripForm, type TripFormData } from '../components/TripForm';
import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7): красивые подтверждения
import { KebabMenu } from '../components/KebabMenu';
import PageHero from '../components/PageHero'; // BUG-002: hero-шапка страницы
import { useIsMobile } from '../components/FilterSheet';
import { api } from '../api/client';
import { loadBought, refreshBoughtFromServer, BOUGHT_SYNC_SOFT_TIMEOUT_MS } from '../utils/tripStaging';
import { tripReadiness, earliestOpenStage, workflowProgress, workflowProgressFill } from '../utils/readiness';
import type { Trip, TripDay } from '../types/tripDetail'; // cleanup-п.9: общий тип (включая progress, п.8)
import { STAGES, type StageId } from '../components/StageTabBar';
import { getTripCover } from '../utils/getTripCover';
import { pluralize } from '../utils/pluralize'; // ревизия скриншотов 29.10: «4 дней» → «4 дня»
// UX-осмотр 31.10 (п.1): счётчики «N приёмов пищи»/«N дней» — единый источник формы слова
import { mealsWord, mealsCountLabel, daysCountLabel } from '../utils/text';
import { formatRub } from '../utils/format';
import { Button } from '../components/Button';
import { useAuth } from '../components/AuthProvider'; // cleanup-п.7: без своего /auth/me
import PageLoader from '../components/PageLoader';
import { cacheTrips, readCachedTrips } from '../offline/tripCache';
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
      menuApproved: trip.menuApproved === true, // redesign п.4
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

function stageOf(p: TripProgress): { label: string; num: number } {
  const meta = STAGES.find(s => s.id === p.stage)!;
  return { label: meta.label, num: meta.num };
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
    }
    try {
      setLoading(cachedAtStart.length === 0);
      setError(null);
      // cleanup-п.7/п.8: список — ОДИН запрос; пользователь уже в AuthContext
      const tripsData = await api.get<Trip[]>('/trips');
      if (!aliveRef.current) return;
      setTrips(tripsData);
      cacheTrips(tripsData);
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
        notes: formData.notes || undefined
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

  const handleDelete = async (trip: Trip) => {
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
        {isMobile ? (
          <PageHero
            title="Походы"
            subtitle={<span style={{ color: 'var(--fire)' }}>{error}</span>}
            right={<Button variant="ghost" onClick={loadData}>Повторить</Button>}
          />
        ) : (
          <div className="page-head">
            <div><h1>Походы</h1><div className="head-sub" style={{ color: 'var(--fire)' }}>{error}</div></div>
            <div className="head-actions"><Button variant="ghost" onClick={loadData}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header — BUG-002 (tasks/bugs-page-headers.md): PageHero с арт-слоем;
          Fix-7 (п.5): иконочная кнопка создания справа; bugs-trip-list п.1: FAB удалён */}
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-trips-head">
          <div className="m-topbar">
            <h1>Походы</h1>
            <button type="button" className="icon-btn primary" onClick={() => setShowCreate(true)} aria-label="Новый поход">
              <Plus size={18} aria-hidden />
            </button>
          </div>
          <div className="m-search">
            <Search size={16} aria-hidden />
            <input value={mQuery} onChange={(e) => setMQuery(e.target.value)} placeholder="Найти поход…" aria-label="Найти поход" />
          </div>
          <div className="m-seg" role="tablist" aria-label="Фильтр походов">
            {([['all', 'Все'], ['active', 'Активные'], ['ready', 'Готовые'], ['past', 'Прошедшие']] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={mFilter === id} className={mFilter === id ? 'active' : ''} onClick={() => setMFilter(id)}>{label}</button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="page-head" data-testid="page-head">
            <div>
              <h1>Походы</h1>
              <div className="head-sub">
                {myTrips.length} {pluralize(myTrips.length, ['поход', 'похода', 'походов'])}
                {' · '}готовых {myTrips.filter(t => progress[t.id]?.ready).length}
                {' · '}активных {myTrips.filter(t => !progress[t.id]?.ready && new Date(t.endDate).getTime() >= Date.now()).length}
              </div>
            </div>
            <div className="head-actions flex">
              <Button variant="primary" onClick={() => setShowCreate(true)}
                      aria-label="Создать поход" title="Создать поход">Новый поход</Button>
            </div>
          </div>
          <div className="toolbar">
            <div className="search-wrap">
              <Search size={16} aria-hidden />
              <input className="search" value={mQuery} onChange={(e) => setMQuery(e.target.value)}
                     placeholder="Найти поход по названию…" aria-label="Найти поход" />
            </div>
            <div className="seg" role="tablist" aria-label="Фильтр походов">
              {([['all', 'Все'], ['active', 'Активные'], ['ready', 'Готовые'], ['past', 'Прошедшие']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mFilter === id}
                        onClick={() => setMFilter(id)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="section-label">Мои походы</div>
        </>
      )}

      {/* Create modal */}
      {showCreate && (
        <TripForm
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {/* U36: Edit modal — имя, описание, даты и люди; смена дат — через предупреждение */}
      {editingTrip && (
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
      )}

      {/* Trips list */}
      {myTrips.length === 0 ? (
        <div className="rounded-xl p-12 text-center" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <Mountain size={48} className="mx-auto mb-4" style={{ color: 'var(--muted)' }} />
          <p className="mb-4" style={{ color: 'var(--muted)' }}>У вас пока нет походов</p>
          <Button variant="primary" onClick={() => setShowCreate(true)}>
            Создать первый поход
          </Button>
        </div>
      ) : (
        <div className={isMobile ? 'space-y-3 trips-list' : 'cards trips-cards'}>
          {myTrips.filter((trip) => {
            if (mQuery.trim() && !trip.name.toLowerCase().includes(mQuery.trim().toLowerCase())) return false;
            const pr = progress[trip.id];
            if (mFilter === 'ready') return Boolean(pr?.ready);
            if (mFilter === 'past') return new Date(trip.endDate).getTime() < Date.now();
            if (mFilter === 'active') return new Date(trip.endDate).getTime() >= Date.now() && !pr?.ready;
            return true;
          }).map(trip => {
            const p = progress[trip.id];
            const stageLabel = p ? stageOf(p) : null;
            const daysCount = trip.days?.length || 0;
            return (
              <div key={trip.id} className="trip-card glass lift"
                   style={{
                     /* Fix-6 (п.6): «на походах должна быть красивая графика, а её нет» —
                        обложки были, но задавлены градиентом 82–88%. Осветляем подложку
                        (35%→70%): рисунок (море/горы/лес/кемпинг) теперь виден фоном,
                        текст остаётся читаемым. Подзадача 4 (30.10.2026): на мобильном
                        градиент гасится (.trip-card background-image:none), а обложка
                        лежит слоем .trip-card__cover с opacity .45 — рисунок виден. */
                     backgroundImage: `linear-gradient(105deg, color-mix(in srgb, var(--bg-0) 70%, transparent) 0%, color-mix(in srgb, var(--bg-0) 35%, transparent) 55%, color-mix(in srgb, var(--bg-0) 55%, transparent) 100%), url(${getTripCover(trip.name)})`,
                     backgroundSize: 'cover',
                     backgroundPosition: 'center',
                   }}>
                <div className="trip-card__cover" style={{ backgroundImage: `url(${getTripCover(trip.name)})` }} aria-hidden />
                <div className="trip-card__kebab">
                  <KebabMenu
                    label={`Действия с походом: ${trip.name}`}
                    testId={`trip-card-kebab-${trip.id}`}
                    items={[
                      {
                        id: 'report',
                        label: 'Отчёт',
                        icon: <FileDown size={16} aria-hidden />,
                        testId: `trip-report-${trip.id}`,
                        // bugs-trip-list п.2: финальный отчёт из kebab карточки.
                        // Связь: после внедрения этапа ⑤ (tasks/trip-workflow-redesign.md)
                        // пункт должен вести на ?stage=ready — согласовать при реализации.
                        onSelect: () => navigate(`/trips/${trip.id}/report`),
                      },
                      {
                        id: 'edit',
                        label: 'Редактировать',
                        icon: <Edit2 size={16} aria-hidden />,
                        testId: `trip-edit-${trip.id}`,
                        onSelect: () => setEditingTrip(trip),
                      },
                      {
                        id: 'delete',
                        label: 'Удалить',
                        icon: <Trash2 size={16} aria-hidden />,
                        danger: true,
                        testId: `trip-delete-${trip.id}`,
                        onSelect: () => { void handleDelete(trip); },
                      },
                    ]}
                  />
                </div>
                {/* Подзадача 4: ВСЯ карточка — тап: открывает поход на текущем этапе */}
                <button
                  type="button"
                  className="block w-full text-left"
                  data-testid={`trip-card-${trip.id}`}
                  aria-label={`Открыть поход: ${trip.name}${p ? ` — этап ${stageLabel?.num} ${stageLabel?.label}` : ''}`}
                  onClick={() => navigate(`/trips/${trip.id}${p ? `?stage=${p.stage}` : ''}`)}
                >
                  <div className="trip-card__head">
                    <div className="min-w-0">
                      <h3 className="trip-card__title">{trip.name}</h3>
                      <div className="trip-card__sub">
                        {new Date(trip.startDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} — {new Date(trip.endDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
                        {' · '}{trip.defaultPeople} чел.
                      </div>
                    </div>
                    <span className={`m-badge ${p?.ready ? 'ok' : ''}`}>{p?.ready ? 'Готов к походу' : 'Запланирован'}</span>
                  </div>
                  <div className="trip-card__meta">
                    <span>{daysCount} {pluralize(daysCount, ['день', 'дня', 'дней'])} · {p?.meals ?? 0} {mealsWord(p?.meals ?? 0)}</span>
                    <b>{p ? formatRub(p.totalCost) : '—'}</b>
                  </div>
                  <div className="trip-card__stats">
                    <div className="trip-stat">Дней<b>{daysCount}</b></div>
                    <div className="trip-stat">Блюд<b>{p?.meals ?? 0}</b></div>
                    <div className="trip-stat">Продуктов<b>{p?.checklistTotal ?? 0}</b></div>
                    <div className="trip-stat">Закупка<b>{p ? formatRub(p.totalCost) : '—'}</b></div>
                  </div>
                  {trip.notes && <p className="trip-card__notes">{trip.notes}</p>}
                  {p && (
                    <div className="m-progress" data-testid={`trip-progress-${trip.id}`}>
                      <span className="m-progress__bar trip-card__bar" aria-hidden>
                        <span style={{ width: `${Math.min(100, Math.round(p.fill * 100))}%` }} />
                      </span>
                      <span className="m-progress__label">
                        {p.ready ? 'Готов' : stageLabel?.label} · {p.stage === 'store' ? `${p.bought}/${p.checklistTotal}`
                          : p.stage === 'checks' ? `${p.facts}/${p.total}`
                          : p.stage === 'shopping' ? `${p.checklistTotal} поз.`
                          : `${p.meals} ${mealsWord(p.meals)}`} · куплено {Math.min(100, Math.round(p.fill * 100))}%
                      </span>
                    </div>
                  )}
                  <div className="trip-card__open">Открыть <span aria-hidden>→</span></div>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {confirmDialog}
    </div>
  );
}

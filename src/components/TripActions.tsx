/**
 * Подзадача 26 аудита (2026-10-29): шапка страницы похода — вынесена из
 * `TripDetailPage.tsx` (R8/R9). Компонент презентационный.
 *
 * Макет trip2.html (решение владельца 07.12.2026, подзадача 1): на мобильном
 * шапка = «назад» (слева) + kebab-меню действий (справа); названия, даты,
 * цена и ккал в шапке не нужны (ux-rules 1.1/1.2 — мы уже внутри похода,
 * каждая цифра живёт на своём экране). На десктопе название остаётся.
 * Kebab: «К списку походов» и «Отчёт по походу» (печать/PDF) — на мобильном
 * липкая полоса сводки скрыта, отчёт больше некуда вынести, кроме шапки.
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

import type { Trip } from '../types/tripDetail';
import { deleteTrip } from '../hooks/useTripsApi';

import { KebabMenu } from './KebabMenu';

export interface TripActionsProps {
  trip: Trip;
  /** «Добавленные позиции» из меню макета — список живёт в TripDetailBody. */
  onOpenManual?: () => void;
}

export function TripActions({ trip, onOpenManual }: TripActionsProps) {
  const navigate = useNavigate();
  // Владелец 07.11.2026: полоса похода липла на «расчётные» 96px (инсет + 60px),
  // а фактическая высота шапки — 72px: между ними оставалась щель 24px, в которой
  // просвечивала прокрутка. Пишем реальную высоту в --trip-head-h, липкость — по ней.
  const headRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = headRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const apply = () => document.documentElement.style.setProperty('--trip-head-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="trip-head-row" ref={headRef}>
      <div className="flex items-center gap-1 min-w-0 flex-1">
        {/* Макет trip2: слева «назад» (родительский экран — список походов).
            .ibtn: 42×42, на телефоне 44×44 (mobile-shell.css, тач-таргет ≥44),
            скрыта на десктопе (там шапку ведёт заголовок и свои действия). */}
        <button
          type="button"
          className="ibtn shrink-0 lg:hidden"
          data-testid="trip-back"
          aria-label="Назад к походам"
          title="Назад к походам"
          onClick={() => navigate('/trips')}
        >
          {/* trip2.html:274 — шеврон, не стрелка с хвостом */}
          <ChevronLeft size={20} strokeWidth={2} aria-hidden />
        </button>
        {/* Шаг 2 mobile-trip-parity: видимый заголовок похода в мобильной шапке
            (макет trip2). На десктопе шапку ведёт page-head; TripActions
            рендерится только в мобильной ветке страницы. */}
        <h1 className="trip-head-title">{trip.name}</h1>
        {/* Макет trip2: kebab действий справа. Пункты, существующие в приложении:
            список походов и отчёт (печать/PDF). «Поделиться итогом» и «Добавленные
            позиции» из макета — вне подзадач 1–3 (нет экрана/контракта), отложены. */}
        <div className="lg:hidden ml-auto shrink-0 trip-head-kebab">
          <KebabMenu
            label="Действия с походом"
            testId="trip-kebab"
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="12" cy="5" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="12" cy="19" r="1.8" />
              </svg>
            }
            items={[
              { id: 'edit', label: 'Редактировать поход', testId: 'trip-kebab-edit', onSelect: () => navigate(`/trips?edit=${trip.id}`) },
              { id: 'delete', label: 'Удалить поход', danger: true, testId: 'trip-kebab-delete', onSelect: () => {
                if (window.confirm('Удалить поход?')) void deleteTrip(trip.id).then(() => navigate('/trips'));
              } },
              { id: 'report', label: 'Отчёт по походу', testId: 'trip-kebab-report', onSelect: () => window.open(`/trips/${trip.id}/print`, '_blank') },
              { id: 'share', label: 'Поделиться итогом', testId: 'trip-kebab-share', onSelect: () => {
                const shared = navigator.share?.({ title: trip.name, url: window.location.href });
                if (shared && typeof shared.catch === 'function') void shared.catch(() => {});
              } },
              { id: 'print', label: 'Печать / PDF', testId: 'trip-kebab-print', onSelect: () => window.open(`/trips/${trip.id}/print`, '_blank') },
              { id: 'manual', label: 'Добавленные позиции', testId: 'trip-kebab-manual', onSelect: () => onOpenManual?.() },
              { id: 'trips', label: 'К списку походов', testId: 'trip-kebab-trips', onSelect: () => navigate('/trips') },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

export default TripActions;

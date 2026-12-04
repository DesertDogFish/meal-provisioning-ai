/**
 * Подзадача 26 аудита (2026-10-29): шапка страницы похода (кнопка «назад»,
 * название, даты, люди) — вынесена из `TripDetailPage.tsx` (R8/R9).
 * Компонент презентационный: состояние живёт в хуке `useTripDetail`.
 *
 * Plan plans/2026-10-30-mobile-workflow-ux.md (подзадачи 1/7): кнопка отчёта
 * на мобильном переехала из полосы готовности в этап ④ и в kebab шапки —
 * здесь kebab-меню «Отчёт по походу» / «Печать / PDF» (случайное нажатие
 * исключено, действия только через меню).
 */
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import type { Trip } from '../types/tripDetail';

import { AppMenuButton } from './AppMenuButton';

export interface TripActionsProps {
  trip: Trip;
}

export function TripActions({ trip }: TripActionsProps) {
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
      <div className="flex items-center gap-1 min-w-0">
        <AppMenuButton />
        {/* Решение владельца 04.12.2026: на телефоне название похода в шапке УБРАНО —
            мы и так в нём, незачем занимать верх. Кнопка меню (слева) остаётся:
            через неё возврат в меню/к походам. На десктопе название прежнее. */}
        <h1 className="hidden md:block text-xl min-[480px]:text-2xl font-bold truncate flex-1 min-w-0" style={{ color: 'var(--text)' }}>{trip.name}</h1>
        {/* «К списку походов» — явный путь назад на телефоне, когда шапка с названием скрыта. */}
        <Link to="/trips" className="md:hidden ml-auto shrink-0 px-2 py-1 rounded-lg text-sm" style={{ color: 'var(--muted)' }} aria-label="К списку походов">← Походы</Link>
      </div>
    </div>
  );

}

export default TripActions;

import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { api } from '../../api/client';

interface Trip { id: string | number; name: string; startDate: string; endDate: string; defaultPeople?: number }

/** k1301: походы под пунктом «Походы» — как .side-sub в trips-web/trip-web. */
export default function SidebarTrips({ onNavigate }: { onNavigate?: () => void }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    let alive = true;
    api.get<Trip[]>('/trips')
      .then((list) => { if (alive) setTrips(Array.isArray(list) ? list : []); })
      .catch(() => { if (alive) setTrips([]); });
    return () => { alive = false; };
  }, []);

  if (!trips || trips.length === 0) return null;

  const fmt = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace(' ', ' ');

  return (
    <div className="side-sub" data-testid="side-trips">
      {trips.map((trip) => {
        const active = pathname.startsWith(`/trips/${trip.id}`);
        return (
          <Link
            key={trip.id}
            // 10.12.2026: без `?stage=menu` — стадию восстанавливает сама
            // страница похода (per-trip ключ), иначе из сайдбара поход всегда
            // открывался на «Меню» и затирал сохранённую стадию.
            to={`/trips/${trip.id}`}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`side-item ${active ? 'is-active' : ''}`}
          >
            <span className="side-item__text">
              <span>{trip.name}</span>
              <small>{fmt(trip.startDate)} — {fmt(trip.endDate)}{trip.defaultPeople ? ` · ${trip.defaultPeople} чел` : ''}</small>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

import type { ReactNode } from 'react';

/** Иконки экрана «Синхронизация» — пути дословно из `provisions/design-lab/sync.js`. */
export type SyncIconName =
  | 'utensils' | 'calendar' | 'list' | 'alert' | 'check'
  | 'cloudOff' | 'refresh' | 'login' | 'chevron';

const PATHS: Record<SyncIconName, ReactNode> = {
  utensils: (<><path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1z" /><path d="M6 17h12" /></>),
  calendar: (<><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></>),
  list: (<><path d="m3 7 2 2 4-4" /><path d="m3 17 2 2 4-4" /><path d="M13 6h8M13 12h8M13 18h8" /></>),
  alert: (<><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>),
  check: (<><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>),
  cloudOff: (<><path d="M3 3l18 18" /><path d="M5.8 5.8A6 6 0 0 0 9 17h9a4 4 0 0 0 1.4-7.8" /></>),
  refresh: (<><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>),
  login: (<><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /></>),
  chevron: (<path d="m6 9 6 6 6-6" />),
};

export default function SyncIcon({ name, className }: { name: SyncIconName; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}

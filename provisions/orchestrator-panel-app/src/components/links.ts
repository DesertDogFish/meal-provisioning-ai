const htmlRoutes: Record<string, string> = {
  '01-shell.html': '/01-shell',
  '02-board.html': '/02-board',
  '02-board-dark.html': '/02-board-dark',
  '03-card-drawer.html': '/03-card-drawer',
  '03-card-drawer-dark.html': '/03-card-drawer-dark',
  '04-metrics.html': '/04-metrics',
  '05-journal.html': '/05-journal',
  '06-settings.html': '/06-settings',
  '06b-roles-soul.html': '/06b-roles-soul',
  '06b-roles-soul-dark.html': '/06b-roles-soul-dark',
  '06c-roles-history.html': '/06c-roles-history',
  '06c-roles-history-dark.html': '/06c-roles-history-dark',
  '07-sidebar.html': '/07-sidebar',
  '08-notifications.html': '/08-notifications',
  '09-epic-stack.html': '/09-epic-stack',
  '10-states.html': '/10-states',
  '11-new-card.html': '/11-new-card',
  '12-tick-report.html': '/12-tick-report',
  '13-model-wizard.html': '/13-model-wizard',
  'index.html': '/',
  'card.html': '/card',
};

export function resolveHref(href: string | undefined, fallback: string): string {
  if (!href) return fallback;
  let out = href;
  for (const [file, route] of Object.entries(htmlRoutes)) {
    out = out.split(file).join(route);
  }
  return out;
}

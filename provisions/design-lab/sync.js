/* Синхронизация — макет экрана (tasks/offline-sync-ui.md).
   Один рендерер на desktop (sync-web.html) и mobile (m-sync.html).
   Принцип: как в iOS — один главный статус, одна кнопка, строки-списки,
   подробности только по нажатию. Данные не сохраняются, кроме темы/журнала. */
(function () {
  'use strict';

  const root = document.getElementById('syncRoot');
  if (!root) return;
  const isMobile = root.getAttribute('data-view') === 'mobile';

  const settingsHref = isMobile ? 'm-settings.html' : 'settings-web.html?sec=offline';
  const loginHref = isMobile ? 'm-login.html' : 'login-web.html';
  const tripHref = isMobile ? 'm-trips.html' : 'trip-web.html';

  const ICONS = {
    utensils: '<path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1z"/><path d="M6 17h12"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    list: '<path d="m3 7 2 2 4-4"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8M13 12h8M13 18h8"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    cloudOff: '<path d="M3 3l18 18"/><path d="M5.8 5.8A6 6 0 0 0 9 17h9a4 4 0 0 0 1.4-7.8"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>'
  };

  function ic(name, cls) {
    return '<svg' + (cls ? ' class="' + cls + '"' : '') +
      ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      ICONS[name] + '</svg>';
  }

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }

  function readFlag(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeFlag(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* no-op */ }
  }

  /* Правки: n — что изменилось, v — значение, k — тон (to / del / add). */
  function baseData() {
    return {
      stuck: [{
        id: 'stuck-meal',
        kind: 'stuck',
        icon: 'calendar',
        title: 'Завтрак · 13 дек',
        right: '11:40',
        open: true,
        diff: [
          { n: 'Порции', v: '2 → 3', k: 'to' },
          { n: 'Блюдо', v: 'Каша с сухофруктами', k: 'to' }
        ],
        err: 'Сервер не принял изменения: блюдо больше не подходит (422).',
        actions: ['retry', 'remove']
      }],
      pending: [{
        id: 'comp-lunch',
        kind: 'pending',
        icon: 'utensils',
        title: 'Обед · 12 дек',
        right: 'Алтай',
        diff: [
          { n: 'Масло', v: '0,6 → 0,8 кг', k: 'to' },
          { n: 'Соль', v: 'убрать', k: 'del' },
          { n: 'Гречка', v: '450 г', k: 'to' }
        ],
        actions: ['trip']
      }, {
        id: 'meal-dinner',
        kind: 'pending',
        icon: 'calendar',
        title: 'Ужин · 12 дек',
        right: 'Новый',
        diff: [
          { n: 'Приём', v: 'Ужин · 12 дек', k: 'add' },
          { n: 'Порций', v: '4', k: 'to' }
        ],
        actions: ['trip']
      }, {
        id: 'checklist-altai',
        kind: 'pending',
        icon: 'list',
        title: 'Взято · Алтай',
        right: '+2 −1',
        diff: [
          { n: 'Масло', v: 'взято', k: 'add' },
          { n: 'Соль', v: 'не взято', k: 'del' },
          { n: 'Сгущёнка', v: 'взято', k: 'add' }
        ],
        actions: ['trip']
      }]
    };
  }

  const JOURNAL = [{
    time: '12:40', out: 'merged',
    text: 'Обед · 12 дек',
    detail: 'Слито: 2 ваших, 1 серверное'
  }, {
    time: '12:35', out: 'sent',
    text: 'Взято · Алтай',
    detail: 'Отправлено: +2 −1'
  }, {
    time: '11:58', out: 'dropped',
    text: 'Обед · 11 дек',
    detail: 'Удалён на сервере — правка снята'
  }, {
    time: '11:40', out: 'stuck',
    text: 'Завтрак · 13 дек',
    detail: 'Не принято: 422'
  }];

  const HERO = {
    default: {
      tone: 'danger', icon: 'alert',
      title: 'Не всё отправлено',
      sub: 'Одна правка не ушла. Остальное отправим сами.',
      btn: { label: 'Синхронизировать', kind: 'primary', act: 'sync' }
    },
    empty: {
      tone: 'ok', icon: 'check',
      title: 'Всё отправлено',
      sub: 'Последняя отправка — 12:40.',
      btn: { label: 'Проверить снова', kind: 'text', act: 'check' }
    },
    offline: {
      tone: 'warn', icon: 'cloudOff',
      title: 'Нет связи',
      sub: 'Правки сохранены на устройстве. Отправим, когда появится сеть.',
      hint: 'Сеть появится — отправим сами'
    },
    syncing: {
      tone: 'accent', icon: 'refresh',
      title: 'Синхронизируем…',
      sub: 'Отправлено 2 из 5.',
      hint: 'Обычно это несколько секунд'
    },
    auth: {
      tone: 'warn', icon: 'login',
      title: 'Нужно войти',
      sub: 'Сессия истекла. Правки сохранены и уйдут после входа.',
      btn: { label: 'Войти', kind: 'primary', href: loginHref }
    },
    stuck: {
      tone: 'danger', icon: 'alert',
      title: 'Нужно решение',
      sub: 'Одну правку не удалось отправить автоматически.',
      btn: { label: 'Синхронизировать', kind: 'primary', act: 'sync' }
    },
    pendingOnly: {
      tone: 'warn', icon: 'refresh',
      title: 'Ждут отправки',
      sub: 'Сохранены на устройстве. Уйдём автоматически или по кнопке.',
      btn: { label: 'Синхронизировать', kind: 'primary', act: 'sync' }
    }
  };

  let state = 'default';
  let data = baseData();
  let journalOpen = readFlag('pv-sync-journal-open') === '1';

  function resetState(name) {
    state = name;
    data = baseData();
    data.journal = JOURNAL.slice();

    if (name === 'empty') {
      data.stuck = [];
      data.pending = [];
      data.journal = [];
    }
    if (name === 'offline') {
      data.stuck = [];
    }
    if (name === 'syncing') {
      data.stuck.forEach(function (item) { item.open = false; });
      data.pending = data.pending.map(function (item, index) {
        if (index === 0) {
          item.current = true;
          item.right = '';
          item.open = true;
          item.actions = [];
        }
        return item;
      });
    }
    if (name === 'auth') {
      data.stuck = [];
    }
    if (name === 'stuck') {
      data.pending = [];
    }
  }

  function heroKey() {
    if (state === 'default' || state === 'stuck') {
      if (!data.stuck.length && !data.pending.length) return 'empty';
      if (!data.stuck.length) return 'pendingOnly';
    }
    return state;
  }

  function heroCount(key) {
    if (key === 'default') {
      const parts = [];
      if (data.stuck.length) parts.push(data.stuck.length + ' не отправлено');
      if (data.pending.length) parts.push(data.pending.length + ' ждут');
      return parts.join(' · ');
    }
    if (key === 'stuck') return data.stuck.length + ' не отправлено';
    if (key === 'pendingOnly') return data.pending.length + ' ждут отправки';
    if (key === 'offline' || key === 'auth') return data.pending.length + ' ждут отправки';
    if (key === 'syncing') return 'Осталось ' + data.pending.length;
    return '';
  }

  function renderHero() {
    const key = heroKey();
    const hero = HERO[key];
    const host = document.getElementById('syncHero');

    let action = '';
    if (hero.btn) {
      if (hero.btn.href) {
        action = '<a class="sync-main-btn" href="' + hero.btn.href + '">' + hero.btn.label + '</a>';
      } else if (hero.btn.kind === 'text') {
        action = '<button class="sync-textbtn" data-act="' + hero.btn.act + '">' + hero.btn.label + '</button>';
      } else {
        action = '<button class="sync-main-btn" data-act="' + hero.btn.act + '">' + hero.btn.label + '</button>';
      }
    }

    const count = heroCount(key);
    host.setAttribute('data-tone', hero.tone);
    host.innerHTML =
      '<span class="sync-hero-ic">' + ic(hero.icon) + '</span>' +
      '<h2 class="sync-hero-title">' + esc(hero.title) + '</h2>' +
      '<p class="sync-hero-sub">' + esc(hero.sub) + '</p>' +
      (count ? '<div class="sync-hero-count">' + esc(count) + '</div>' : '') +
      (action || hero.hint
        ? '<div class="sync-hero-act">' + action +
          (hero.hint ? '<span class="sync-hint">' + esc(hero.hint) + '</span>' : '') + '</div>'
        : '');
  }

  function diffHtml(item) {
    if (!item.diff || !item.diff.length) return '';
    return '<ul class="sync-diff">' + item.diff.map(function (line) {
      return '<li><span class="n">' + esc(line.n) + '</span>' +
        '<span class="v" data-k="' + line.k + '">' + esc(line.v) + '</span></li>';
    }).join('') + '</ul>';
  }

  function actionsHtml(item) {
    if (item.current || !item.actions || !item.actions.length) return '';
    const buttons = [];
    if (item.actions.indexOf('retry') !== -1) {
      buttons.push('<button class="sync-tbtn" data-act="retry">Повторить</button>');
    }
    if (item.actions.indexOf('remove') !== -1) {
      buttons.push('<button class="sync-tbtn is-danger" data-act="remove">Снять</button>');
    }
    if (item.actions.indexOf('trip') !== -1) {
      buttons.push('<a class="sync-link" href="' + tripHref + '">Открыть поход<span aria-hidden="true">→</span></a>');
    }
    return '<div class="sync-actions">' + buttons.join('') + '</div>';
  }

  function rowHtml(item) {
    const bodyId = 'sync-body-' + item.id;
    const open = !!item.open;
    const right = item.current
      ? '<span class="sync-row-right is-live"><span class="dot"></span>сейчас</span>'
      : (item.right ? '<span class="sync-row-right">' + esc(item.right) + '</span>' : '');

    const head =
      '<button class="sync-row-head" data-toggle aria-expanded="' + String(open) + '" aria-controls="' + bodyId + '">' +
        '<span class="sync-row-ic">' + ic(item.icon) + '</span>' +
        '<span class="sync-row-main">' +
          '<span class="sync-row-title">' + esc(item.title) + '</span>' +
        '</span>' +
        right +
        ic('chevron', 'sync-caret') +
      '</button>';

    return '<article class="sync-row' + (open ? ' is-open' : '') + '" data-id="' + item.id + '"' +
      ' data-kind="' + item.kind + '"' + (item.current ? ' data-current="1"' : '') + '>' +
        head +
        '<div class="sync-row-body" id="' + bodyId + '"' + (open ? '' : ' hidden') + '>' +
          diffHtml(item) +
          (item.err ? '<p class="sync-err">' + esc(item.err) + '</p>' : '') +
          actionsHtml(item) +
        '</div>' +
      '</article>';
  }

  function section(label, items) {
    return '<section class="sync-sec">' +
      '<div class="sync-sec-head"><span class="sync-sec-title">' + label + '</span></div>' +
      '<div class="sync-list">' + items.map(rowHtml).join('') + '</div>' +
    '</section>';
  }

  function renderLists() {
    const parts = [];
    if (data.stuck.length) parts.push(section('Не отправлено', data.stuck));
    if (data.pending.length) parts.push(section('Ждут отправки', data.pending));
    document.getElementById('syncLists').innerHTML = parts.join('');
  }

  function renderJournal() {
    const host = document.getElementById('syncJournal');
    const count = document.getElementById('journalCount');
    const toggle = document.getElementById('journalToggle');

    host.hidden = !journalOpen;
    toggle.setAttribute('aria-expanded', String(journalOpen));
    toggle.textContent = journalOpen ? 'Скрыть' : 'Показать';
    if (count) count.textContent = String(data.journal.length);

    if (!data.journal.length) {
      host.innerHTML = '<div class="sync-journal-empty">Пока пусто. Здесь появятся записи, когда синхронизация что-то отправит или сольёт.</div>';
      return;
    }

    host.innerHTML = data.journal.map(function (entry) {
      return '<div class="sync-jrow" data-out="' + entry.out + '">' +
        '<span class="sync-jdot" aria-hidden="true"></span>' +
        '<span class="sync-jtext">' + esc(entry.text) +
          (entry.detail ? '<span class="sync-jdetail">' + esc(entry.detail) + '</span>' : '') +
        '</span>' +
        '<span class="sync-jtime">' + entry.time + '</span>' +
      '</div>';
    }).join('');
  }

  /* Знак в навигации: та же точка STATUS, что и у сетевой плашки в app.js. */
  const MARK_TITLE = {
    online: 'Синхронизация: всё отправлено',
    pending: 'Синхронизация: правки ждут отправки',
    syncing: 'Синхронизация: идёт отправка',
    offline: 'Синхронизация: нет связи',
    error: 'Синхронизация: есть проблемы',
    auth: 'Синхронизация: нужен вход'
  };

  function updateMarkStatus() {
    let status;
    if (state === 'syncing') status = 'syncing';
    else if (state === 'offline') status = 'offline';
    else if (state === 'auth') status = 'auth';
    else if (data.stuck.length) status = 'error';
    else if (data.pending.length) status = 'pending';
    else status = 'online';
    document.documentElement.setAttribute('data-sync-status', status);
    const mark = document.querySelector('.side-mark');
    if (mark) mark.title = MARK_TITLE[status];
  }

  function render() {
    renderHero();
    renderLists();
    renderJournal();
    updateMarkStatus();
  }

  /* ---------- Тосты ---------- */
  function toast(message) {
    let host = document.getElementById('syncToasts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'syncToasts';
      host.className = 'sync-toasts';
      host.setAttribute('role', 'status');
      document.body.appendChild(host);
    }
    const item = document.createElement('div');
    item.className = 'sync-toast';
    item.textContent = message;
    host.appendChild(item);
    setTimeout(function () { item.remove(); }, 2600);
  }

  /* ---------- Подтверждение снятия ---------- */
  const overlay = document.createElement('div');
  overlay.className = 'sync-overlay';
  overlay.id = 'syncOverlay';
  overlay.innerHTML =
    '<div class="sync-modal" role="dialog" aria-modal="true" aria-labelledby="sync-modal-title">' +
      '<div class="sync-modal-head"><h2 class="sync-modal-title" id="sync-modal-title">Снять правку?</h2></div>' +
      '<div class="sync-modal-body">На сервер она не уйдёт. Если правка нужна, внесите её заново.</div>' +
      '<div class="sync-modal-foot">' +
        '<button class="sync-mbtn" data-m="cancel">Оставить</button>' +
        '<button class="sync-mbtn is-danger" data-m="ok">Снять</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(overlay);

  let pendingRemove = null;
  let lastFocus = null;

  function openRemove(item) {
    pendingRemove = item;
    lastFocus = document.activeElement;
    overlay.classList.add('is-open');
    overlay.querySelector('[data-m="cancel"]').focus();
  }

  function closeModal() {
    overlay.classList.remove('is-open');
    pendingRemove = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function nowTime() {
    const now = new Date();
    return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  }

  function confirmRemove() {
    if (!pendingRemove) return;
    const id = pendingRemove.id;
    const title = pendingRemove.title;
    data.stuck = data.stuck.filter(function (item) { return item.id !== id; });
    data.pending = data.pending.filter(function (item) { return item.id !== id; });
    data.journal.unshift({
      time: nowTime(), out: 'dropped',
      text: title, detail: 'Снято вручную — на сервер не уйдёт'
    });
    closeModal();
    render();
    toast('Правка снята с очереди');
  }

  /* ---------- Действия ---------- */
  function findItem(id) {
    return data.stuck.concat(data.pending).filter(function (item) { return item.id === id; })[0] || null;
  }

  function handle(act, element) {
    if (act === 'sync') {
      toast('Синхронизация запущена');
      return;
    }
    if (act === 'check') {
      toast('Отправлять нечего');
      return;
    }
    if (act === 'retry') {
      toast('Пробуем ещё раз…');
      return;
    }
    if (act === 'remove') {
      const row = element.closest('.sync-row');
      const item = row ? findItem(row.getAttribute('data-id')) : null;
      if (item) openRemove(item);
    }
  }

  /* ---------- События ---------- */
  document.addEventListener('click', function (event) {
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      const row = toggle.closest('.sync-row');
      const body = row.querySelector('.sync-row-body');
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      body.hidden = open;
      row.classList.toggle('is-open', !open);
      return;
    }

    const act = event.target.closest('[data-act]');
    if (act) { handle(act.getAttribute('data-act'), act); return; }

    if (event.target.closest('#journalToggle')) {
      journalOpen = !journalOpen;
      writeFlag('pv-sync-journal-open', journalOpen ? '1' : '0');
      renderJournal();
      return;
    }

    const modalAct = event.target.closest('[data-m]');
    if (modalAct) {
      if (modalAct.getAttribute('data-m') === 'ok') confirmRemove();
      else closeModal();
      return;
    }

    if (event.target === overlay) { closeModal(); return; }

    if (event.target.closest('#devToggle')) {
      const btn = document.getElementById('devToggle');
      const body = document.getElementById('devbarStates');
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      body.hidden = open;
      return;
    }

    const stateBtn = event.target.closest('[data-screen-state]');
    if (stateBtn) {
      resetState(stateBtn.getAttribute('data-screen-state'));
      document.querySelectorAll('[data-screen-state]').forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn === stateBtn));
      });
      render();
      return;
    }

    if (event.target.closest('#devTheme')) {
      const current = document.documentElement.getAttribute('data-theme');
      const next = current === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      writeFlag('pv-theme', next);
      const btn = document.getElementById('devTheme');
      if (btn) btn.textContent = next === 'light' ? 'Тема: светлая' : 'Тема: тёмная';
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && overlay.classList.contains('is-open')) closeModal();
  });

  resetState('default');
  render();
})();

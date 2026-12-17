/* D1 · интерактивная панель оркестратора (k4734).
   S2-доска и S7-боковая на моках: DnD без библиотек, рычаги, стек эпика, темы.
   Данные - window.MOCK_PANEL из mock.js. Бэкенда нет. */
(function () {
  'use strict';

  var M = window.MOCK_PANEL;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var STATUS = { running: 'работает', suspended: 'приостановлена', blocked: 'заблокирована', waiting: 'ждёт', done: 'готово', failed: 'сбой' };
  var STAGE_COLS = ['todo', 'in_progress', 'review', 'testing', 'pre_release'];
  var TYPE_FILTERS = ['type', 'priority', 'status'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function toggleIn(arr, v) {
    var i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1); else arr.push(v);
    return arr;
  }

  var state = {
    cards: M.cards.map(function (c) { return Object.assign({}, c); }),
    columns: M.columns.map(function (c) { return Object.assign({}, c); }),
    releases: M.releases.map(function (r) { return Object.assign({}, r); }),
    release: '',
    mode: 'kanban',
    intake: true,
    manual: false,
    stop: false,
    autos: { push: true, merge: true, retries: true, failover: false },
    search: '',
    filters: { type: [], priority: [], status: [] },
    collapsed: ['done', 'archive'],
    epicOpen: [],
    sidebarState: 'collapsed',
    view: 'board',
    tab: 'board',
    theme: 'light',
    drag: null,
    prerelease: { stage: 'idle', blocked: false }
  };

  var dropCtx = null;
  var lastDragEnd = 0;

  /* ---------- данные ---------- */

  function colById(id) { return state.columns.filter(function (c) { return c.id === id; })[0] || null; }
  function cardById(id) { return state.cards.filter(function (c) { return c.id === id; })[0] || null; }
  function releaseObj() {
    return state.releases.filter(function (r) { return r.id === state.release; })[0] || state.releases[0];
  }
  function cardsIn(colId) {
    return state.cards.filter(function (c) { return c.columnId === colId; });
  }
  function matches(card) {
    if (state.search) {
      var q = state.search.toLowerCase();
      var hay = (card.id + ' ' + card.title + ' ' + card.agent + ' ' + (card.epic || '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    var f = state.filters;
    if (f.type.length && !has(f.type, card.type)) return false;
    if (f.priority.length && !has(f.priority, card.priority)) return false;
    if (f.status.length && !has(f.status, card.status)) return false;
    if (state.release && has(STAGE_COLS, card.columnId) && card.release !== state.release) return false;
    return true;
  }
  function cardsOf(colId) {
    return state.cards.filter(function (c) { return c.columnId === colId && matches(c); });
  }

  /* ---------- разметка карточки и колонки ---------- */

  function cardHTML(card, opts) {
    opts = opts || {};
    var stackTop = card.stack
      ? '<span class="tc-layers" aria-hidden="true"><i class="tc-layer l2"></i><i class="tc-layer l1"></i></span>'
      : '';
    var stackBadge = card.stack
      ? '<span class="tc-stack" aria-hidden="true"><i class="tc-stack-layer a"></i><i class="tc-stack-layer b"></i><i class="tc-stack-layer c"></i><span class="tc-stack-n">' + card.stack + '</span></span>'
      : '';
    var unread = card.unread ? '<span class="tc-unread">' + card.unread + ' непрочитанных</span>' : '';
    return '<article class="task-card' + (opts.extraClass ? ' ' + opts.extraClass : '') + '"' +
      ' draggable="' + (opts.draggable === false ? 'false' : 'true') + '"' +
      ' tabindex="0" data-card="' + esc(card.id) + '" data-type="' + card.type + '"' +
      ' data-priority="' + card.priority + '" data-status="' + card.status + '"' +
      ' data-epic="' + (card.epic || '') + '"' +
      ' aria-label="' + esc(card.id + ': ' + card.title + ' · ' + STATUS[card.status]) + '">' +
      stackTop +
      '<span class="task-card__surface">' +
        '<span class="tc-top">' +
          '<span class="tc-id">' + esc(card.id) + '</span>' +
          '<span class="tc-crit"><i class="tc-crit-dot" aria-hidden="true"></i>' + card.priority + '</span>' +
          '<span class="tc-c">' + card.size + '</span>' +
        '</span>' +
        '<span class="tc-title">' + esc(card.title) + '</span>' +
        '<span class="tc-meta">' +
          '<i class="i status-i tc-status" data-status="' + card.status + '" role="img" aria-label="Статус: ' + STATUS[card.status] + '"></i>' +
          '<span class="tc-agent">' + esc(card.agent) + '</span>' +
          '<span class="tc-time">~' + card.estimate + ' мин</span>' +
          unread +
        '</span>' +
      '</span>' + stackBadge + '</article>';
  }

  function epicHTML(card) {
    var open = has(state.epicOpen, card.id);
    var kids = open ? (M.epicChildren[card.id] || []) : [];
    var children = kids.map(function (kid) {
      var c = cardById(kid.cardId);
      if (!c) return '';
      var col = colById(c.columnId);
      var order = kid.locked
        ? '<span class="d1-order is-locked" aria-hidden="true"><i class="i i-lock"></i></span>'
        : '<span class="d1-order" aria-hidden="true">' + kid.order + '</span>';
      return '<div class="d1-epic-child' + (kid.locked ? ' is-locked' : '') + '">' + order +
        '<div class="d1-epic-child-card">' +
          '<div class="d1-child-top">' +
            '<span class="tc-id">' + esc(c.id) + '</span>' +
            '<i class="i status-i" data-status="' + c.status + '" role="img" aria-label="Статус: ' + STATUS[c.status] + '"></i>' +
            '<span class="d1-child-col">' + esc(col.title) + '</span>' +
          '</div>' +
          '<div class="d1-child-title">' + esc(c.title) + '</div>' +
        '</div>' +
        (kid.locked ? '<span class="d1-lock tip" data-tip="' + esc(kid.lockReason) + '"><i class="i i-lock" aria-hidden="true"></i></span>' : '') +
      '</div>';
    }).join('');
    return '<div class="d1-epic' + (open ? ' is-open' : '') + '" data-epic="' + card.id + '">' +
      cardHTML(card, { extraClass: 'd1-stack-card' }) +
      '<div class="d1-epic-children"><div class="d1-epic-children-inner">' + children + '</div></div>' +
    '</div>';
  }

  function toggleEpic(id) {
    var open = !has(state.epicOpen, id);
    toggleIn(state.epicOpen, id);
    renderColumns();
    if (!open) return;
    var node = document.querySelector('.d1-epic[data-epic="' + id + '"]');
    if (!node) return;
    node.classList.add('is-opening');
    setTimeout(function () { node.classList.remove('is-opening'); }, 320);
  }

  function preReleaseActions() {
    var rel = releaseObj();
    var pr = state.prerelease;
    var label = 'Проверить';
    var disabled = true;
    var tip = 'Скоуп не закреплён';
    if (pr.stage === 'merged') { label = 'Готово'; disabled = true; tip = 'Релиз смержен'; }
    else if (pr.stage === 'pr') {
      label = 'Смержить';
      disabled = state.autos.merge || pr.blocked;
      tip = state.autos.merge ? 'Авто-мерж включён' : (pr.blocked ? 'Мержи заблокированы' : 'Смержить ПР вручную');
    }
    else if (pr.stage === 'pushed') { label = 'Создать ПР'; disabled = pr.blocked; tip = 'Ветка залита - создать ПР'; }
    else if (pr.stage === 'checks-green') { label = 'Залить'; disabled = pr.blocked; tip = 'Проверки зелёные - залить релизную ветку'; }
    else if (pr.stage === 'checks-running') { label = 'Проверяем…'; disabled = true; tip = 'Проверки идут'; }
    else if (rel.locked) { label = 'Проверить'; disabled = pr.blocked; tip = 'Запустить проверки релиза'; }

    return '<div class="d1-col-actions">' +
      '<button class="btn btn-secondary btn-sm" type="button" data-action="prerelease-main"' + (disabled ? ' disabled' : '') + ' title="' + tip + '">' + label + '</button>' +
      '<button class="btn-icon tip' + (pr.blocked ? ' is-danger' : '') + '" type="button" data-action="toggle-merges" data-tip="' + (pr.blocked ? 'Разблокировать мержи' : 'Заблокировать мержи') + '" aria-pressed="' + pr.blocked + '"><i class="i i-lock" aria-hidden="true"></i></button>' +
    '</div>';
  }

  function columnHTML(col) {
    var cards = cardsOf(col.id);
    if (has(state.collapsed, col.id)) {
      return '<button class="col-collapsed" type="button" data-action="fold" data-col="' + col.id + '" title="Развернуть ' + col.title + '" aria-label="Развернуть ' + col.title + ', ' + cards.length + ' карточек">' +
        '<span class="col-collapsed-n">' + cards.length + '</span>' +
        '<span class="col-collapsed-label">' + col.title + '</span>' +
        '<i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i></button>';
    }
    var wip = col.wip ? '<span class="col-wip">' + cards.length + ' / ' + col.wip + '</span>' : '';
    var head = '<div class="col-head">' +
      '<span class="col-name">' + col.title + '</span>' +
      '<span class="count-chip">' + cards.length + '</span>' + wip +
      '<button class="col-add" type="button" data-action="new-card" data-col="' + col.id + '" aria-label="Добавить карточку в ' + col.title + '"><i class="i i-plus" aria-hidden="true"></i></button>' +
      '<button class="col-fold" type="button" data-action="fold" data-col="' + col.id + '" title="Свернуть колонку ' + col.title + '" aria-label="Свернуть колонку ' + col.title + '"><i class="i i-chev-left" aria-hidden="true"></i></button>' +
      '</div>';
    var actions = col.id === 'pre_release' ? preReleaseActions() : '';
    var body = cards.map(function (c) { return c.stack ? epicHTML(c) : cardHTML(c); }).join('');
    var frozen = col.id === 'pre_release' && state.prerelease.blocked
      ? '<div class="d1-frozen"><i class="i i-lock" aria-hidden="true"></i>скоуп заморожен</div>'
      : '';
    return '<section class="column ' + (col.id === 'triage' ? 'col-triage' : 'col-standard') + '" data-col="' + col.id + '" aria-label="' + col.title + '">' +
      head + actions + frozen +
      '<div class="col-body" data-drop="' + col.id + '">' + body + '</div>' +
      '</section>';
  }

  function renderColumns() { $('#columns').innerHTML = state.columns.map(columnHTML).join(''); }

  /* ---------- тулбар, статус-строка, футер ---------- */

  function syncToolbar() {
    var sel = $('#release-select');
    sel.innerHTML = state.releases.map(function (r) {
      return '<option value="' + esc(r.id) + '"' + (r.id === state.release ? ' selected' : '') + '>' + esc(r.label) + '</option>';
    }).join('');
    $$('#mode-seg [data-mode]').forEach(function (b) {
      var on = b.dataset.mode === state.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('#intake-switch').checked = state.intake;
    $('#manual-switch').checked = state.manual;
    var stop = $('#stop-btn');
    stop.classList.toggle('is-danger', state.stop);
    stop.setAttribute('aria-pressed', String(state.stop));
    $$('.tool-chip[data-auto]').forEach(function (b) {
      var on = state.autos[b.dataset.auto];
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    renderFilterCount();
  }

  function renderReleaseLine() {
    var rel = releaseObj();
    var pre = state.cards.filter(function (c) { return c.columnId === 'pre_release' && (!rel.id || c.release === rel.id); });
    var text;
    if (!rel.id) {
      text = 'Канбан · приём из Triage ' + (state.intake ? 'открыт' : 'закрыт') + ' · карточек ' + state.cards.length;
    } else {
      var checks = state.prerelease.stage === 'idle' ? 'проверки не запускались'
        : state.prerelease.stage === 'checks-running' ? 'проверки идут'
        : 'проверки зелёные';
      text = rel.label + ' · ' + (rel.locked ? 'скоуп закреплён' : 'скоуп не закреплён') +
        ' (в Pre-release ' + pre.length + '/' + rel.scope + ') · ' + checks;
    }
    $('#release-line').innerHTML = '<span class="d1-release-dot' + (rel.id ? ' is-release' : '') + '"></span><span>' + esc(text) + '</span>' +
      (state.mode === 'release' ? '<span class="tag">режим Релиз: скоуп не пополняется сам</span>' : '') +
      (state.manual ? '<span class="tag">ручной режим: owner-этапы ждут решения</span>' : '');
  }

  function renderFooter() {
    var inWork = cardsIn('in_progress').length;
    var shown = state.cards.filter(matches).length;
    $('#footer-meta').innerHTML =
      '<span>карточек ' + state.cards.length + '</span><span class="sep">·</span>' +
      '<span>в работе ' + inWork + '</span><span class="sep">·</span>' +
      '<span>пул ' + M.pool.busy + '/' + M.pool.total + '</span><span class="sep">·</span>' +
      '<span class="footer-guard"><i class="i i-shield" aria-hidden="true"></i>guard ok</span>' +
      (shown !== state.cards.length ? '<span class="sep">·</span><span>показано ' + shown + '</span>' : '') +
      '<span class="sep">·</span><span>агенты: coder-1m идёт (edit), coder-2j висит 12 мин</span>';
  }

  function activeFilters() {
    var out = [];
    TYPE_FILTERS.forEach(function (k) {
      state.filters[k].forEach(function (v) { out.push({ key: k, value: v }); });
    });
    return out;
  }

  function filterLabel(f) {
    if (f.key === 'type') return 'Тип: ' + f.value;
    if (f.key === 'priority') return 'Критичность: ' + f.value;
    return 'Статус: ' + f.value;
  }

  function renderFilterBar() {
    var act = activeFilters();
    var bar = $('#filters-bar');
    bar.hidden = act.length === 0;
    bar.innerHTML = act.length
      ? act.map(function (f) {
          return '<span class="filter-chip">' + esc(filterLabel(f)) + ' <button type="button" data-action="remove-filter" data-key="' + f.key + '" data-value="' + esc(f.value) + '" aria-label="Убрать фильтр ' + esc(filterLabel(f)) + '"><i class="i i-x" aria-hidden="true"></i></button></span>';
        }).join('') + '<button class="filter-reset" type="button" data-action="reset-filters">Сброс</button>'
      : '';
  }

  function renderFilterCount() {
    var n = activeFilters().length;
    var badge = $('#filter-count');
    badge.hidden = n === 0;
    badge.textContent = n;
    $('#filter-note').textContent = 'Активно: ' + n;
  }

  /* ---------- S7 · боковая панель ---------- */

  function poolHTML() {
    var p = M.pool;
    return '<div class="sb-pool" aria-label="Пул: занято ' + p.busy + ' из ' + p.total + '">' +
      '<span class="sb-pool-label">Пул ' + p.busy + '/' + p.total + '</span>' +
      p.models.map(function (m) {
        var dots = '';
        for (var i = 0; i < m.count; i++) dots += '<i class="pd' + (i < m.busy ? ' on' : '') + '"></i>';
        return '<span class="sb-pool-group tip" data-tip="' + esc(m.label + ' - занято ' + m.busy + ' из ' + m.count) + '">' +
          '<span class="sb-pool-name">' + esc(m.name) + '</span>' +
          '<span class="pdots" aria-hidden="true">' + dots + '</span></span>';
      }).join('') +
    '</div>';
  }

  function sbGroup(colId) {
    var col = colById(colId);
    var cards = cardsIn(colId);
    var wip = col.wip ? '<span class="sb-group-wip">' + cards.length + ' / ' + col.wip + '</span>' : '';
    return '<section class="sb-group" aria-label="' + col.title + '">' +
      '<div class="sb-group-head"><span class="sb-group-name">' + col.title + '</span><span class="count-chip">' + cards.length + '</span>' + wip +
      '<button class="col-add" type="button" data-action="new-card" data-col="' + colId + '" aria-label="Добавить карточку в ' + col.title + '"><i class="i i-plus" aria-hidden="true"></i></button></div>' +
      '<div class="sb-cards" data-drop="' + colId + '">' + cards.map(function (c) { return cardHTML(c); }).join('') + '</div></section>';
  }

  function stripHTML(colId, side) {
    var col = colById(colId);
    var n = cardsIn(colId).length;
    return '<button class="sb-strip tip' + (side === 'left' ? ' sb-strip-left' : '') + '" type="button" data-action="sb-state" data-sb="' + colId + '" data-tip="Открыть ' + col.title + ' - ' + n + ' карточек" aria-label="Открыть ' + col.title + ', ' + n + ' карточек">' +
      '<span class="sb-strip-n">' + n + '</span>' +
      '<span class="sb-strip-label">' + col.title + '</span>' +
      '<i class="i ' + (side === 'left' ? 'i-chev-right' : 'i-chev-left') + ' sb-strip-chevron" aria-hidden="true"></i></button>';
  }

  function flyoutHead(title, count) {
    return '<div class="sb-flyout-head"><span class="sb-flyout-title">' + title + ' <span class="count-chip">' + count + '</span></span>' +
      '<button class="btn-icon" type="button" data-action="sb-state" data-sb="collapsed" aria-label="Свернуть"><i class="i i-x" aria-hidden="true"></i></button></div>';
  }

  function triageFlyout() {
    var cards = cardsIn('triage');
    return '<aside class="sb-flyout sb-flyout-left" aria-label="Triage">' +
      flyoutHead('Triage', cards.length) +
      '<div class="sb-flyout-body"><div class="sb-flyout-list" data-drop="triage">' + cards.map(function (c) { return cardHTML(c); }).join('') + '</div></div>' +
      '<div class="sb-flyout-foot"><button class="sb-flyout-collapse" type="button" data-action="sb-state" data-sb="collapsed"><i class="i i-arrow-left" aria-hidden="true"></i>Свернуть</button></div>' +
    '</aside>';
  }

  function doneFlyout() {
    var done = cardsIn('done');
    var arch = cardsIn('archive');
    return '<aside class="sb-flyout sb-flyout-right" aria-label="Done и Archive">' +
      flyoutHead('Done / Archive', done.length + arch.length) +
      '<nav class="sb-flyout-tabs" aria-label="Готовые и архив">' +
        '<button class="sb-flyout-tab" type="button" data-tab="done" data-action="sb-state" data-sb="done">Done <span class="count-chip">' + done.length + '</span></button>' +
        '<button class="sb-flyout-tab" type="button" data-tab="archive" data-action="sb-state" data-sb="archive">Archive <span class="count-chip">' + arch.length + '</span></button>' +
      '</nav>' +
      '<div class="sb-flyout-body">' +
        '<div class="sb-flyout-list sb-list-done" data-drop="done">' + done.map(function (c) { return cardHTML(c); }).join('') + '</div>' +
        '<div class="sb-flyout-list sb-list-archive" data-drop="archive">' + arch.map(function (c) { return cardHTML(c); }).join('') + '</div>' +
      '</div>' +
      '<div class="sb-flyout-foot"><button class="sb-flyout-collapse" type="button" data-action="sb-state" data-sb="collapsed"><i class="i i-arrow-right" aria-hidden="true"></i>Свернуть</button></div>' +
    '</aside>';
  }

  function leverBtn(lever, icon, label, on, extra) {
    return '<button class="btn-icon tip ' + (on ? 'is-on' : 'is-off') + (extra ? ' ' + extra : '') + '" type="button" data-action="lever" data-lever="' + lever + '" data-tip="' + esc(label) + '" aria-label="' + esc(label) + '" aria-pressed="' + String(!!on) + '"><i class="i ' + icon + '" aria-hidden="true"></i></button>';
  }

  function sbLevers() {
    return '<div class="sb-levers">' +
      leverBtn('mode', 'i-board', 'Режим: ' + (state.mode === 'kanban' ? 'Канбан' : 'Релиз'), true) +
      leverBtn('intake', 'i-inbox', 'Приём из Triage: ' + (state.intake ? 'открыт' : 'закрыт'), state.intake) +
      leverBtn('manual', 'i-user', 'Ручной режим: ' + (state.manual ? 'вкл' : 'выкл'), state.manual) +
      leverBtn('stop', 'i-stop', 'Стоп: ' + (state.stop ? 'вкл' : 'выкл'), state.stop, state.stop ? 'is-danger' : '') +
    '</div>';
  }

  function sidebarHTML() {
    var rel = releaseObj();
    return '<header class="sb-head">' + poolHTML() +
      '<button class="btn btn-ghost sb-open" type="button" data-action="view-board"><i class="i i-expand" aria-hidden="true"></i>Открыть полную</button>' +
      '</header>' +
      '<div class="sb-release"><i class="i i-flag" aria-hidden="true"></i><span>' + esc(rel.label) + '</span>' +
        (rel.id ? '<span class="sb-release-scope">' + (rel.locked ? 'скоуп закреплён' : 'скоуп не закреплён') + '</span>' : '') +
      '</div>' +
      '<div class="sb-main">' +
        stripHTML('triage', 'left') +
        '<div class="sb-board" aria-label="Центральные колонки доски">' + STAGE_COLS.map(sbGroup).join('') + '</div>' +
        '<div class="sb-strips-right">' + stripHTML('done', 'right') + stripHTML('archive', 'right') + '</div>' +
        '<button class="sb-scrim" type="button" data-action="sb-state" data-sb="collapsed" tabindex="-1" aria-hidden="true"></button>' +
        triageFlyout() + doneFlyout() +
      '</div>' +
      '<footer class="sb-foot">' + sbLevers() + '</footer>';
  }

  function renderSidebar() { $('#sidebar').innerHTML = sidebarHTML(); }

  /* ---------- представления ---------- */

  var PLACEHOLDER = {
    metrics: { eyebrow: 'S4 · Метрики', title: 'Метрики', text: 'KPI, графики, калибровка и блок экспериментов - экран среза D4.', icon: 'i-chart', slot: 'Экран поставляется срезом D4' },
    journal: { eyebrow: 'S5 · Журнал', title: 'Журнал', text: 'Лента событий с фильтрами, live-паузой и подгрузкой по курсору - срез D4.', icon: 'i-journal', slot: 'Экран поставляется срезом D4' },
    settings: { eyebrow: 'S6 · Настройки', title: 'Настройки', text: 'Все ключи, Соул ролей и мастер добавления модели - срез D3.', icon: 'i-sliders', slot: 'Экран поставляется срезом D3' }
  };

  function renderPlaceholder(tab) {
    var t = PLACEHOLDER[tab] || PLACEHOLDER.metrics;
    $('#ph-eyebrow').textContent = t.eyebrow;
    $('#ph-title').textContent = t.title;
    $('#ph-text').textContent = t.text;
    $('#ph-icon').className = 'i ' + t.icon;
    $('#placeholder-view .frame-slot-title').textContent = t.slot;
  }

  function renderViews() {
    var boardTab = state.tab === 'board';
    $('#board-view').hidden = !(boardTab && state.view === 'board');
    $('#sidebar-view').hidden = !(boardTab && state.view === 'sidebar');
    $('#placeholder-view').hidden = boardTab;
    document.documentElement.dataset.state = (boardTab && state.view === 'sidebar') ? state.sidebarState : 'collapsed';
    $('#tabs').dataset.active = state.tab;
    var vt = $('#view-toggle');
    vt.classList.toggle('is-on', boardTab && state.view === 'sidebar');
    vt.dataset.tip = boardTab && state.view === 'sidebar' ? 'Показать полную доску S1/S2' : 'Показать боковую панель S7';
  }

  function setTab(tab) {
    state.tab = tab;
    if (tab !== 'board' && state.view !== 'board') state.view = 'board';
    if (tab !== 'board') renderPlaceholder(tab);
    renderViews();
  }

  function setView(view) {
    state.view = view;
    if (view === 'sidebar') {
      state.tab = 'board';
      renderSidebar();
    }
    renderViews();
  }

  function setSidebarState(s) {
    state.sidebarState = s;
    document.documentElement.dataset.state = s;
  }

  /* ---------- темы ---------- */

  function readTheme() {
    try {
      var t = localStorage.getItem('orchestrator-panel-theme');
      if (t === 'dark' || t === 'light') state.theme = t;
    } catch (e) { /* file:// без localStorage - светлая по умолчанию */ }
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    $('#theme-icon').className = 'i ' + (state.theme === 'dark' ? 'i-sun' : 'i-moon');
    $('#theme-toggle').dataset.tip = 'Тема: ' + (state.theme === 'dark' ? 'тёмная' : 'светлая');
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('orchestrator-panel-theme', state.theme); } catch (e) { /* ignore */ }
    applyTheme();
  }

  /* ---------- тосты ---------- */

  function toast(title, text, tone) {
    var stack = $('#toasts');
    if (!stack) return;
    var icon = tone === 'success' ? 'i-check' : (tone === 'danger' || tone === 'warning') ? 'i-alert' : 'i-activity';
    var node = document.createElement('div');
    node.className = 'toast toast--' + (tone || 'accent');
    node.innerHTML = '<div class="toast-head"><i class="i ' + icon + ' toast-icon" aria-hidden="true"></i><span class="toast-title">' + esc(title) + '</span></div>' +
      '<div class="toast-row"><span class="toast-text">' + esc(text) + '</span><div class="toast-actions"><button class="btn btn-ghost" type="button">Скрыть</button></div></div>' +
      '<button class="toast-close" type="button" aria-label="Закрыть"><i class="i i-x" aria-hidden="true"></i></button>';
    stack.appendChild(node);
    function kill() { if (node.parentNode) node.parentNode.removeChild(node); }
    node.querySelector('.toast-close').addEventListener('click', kill);
    node.querySelector('.toast-actions .btn').addEventListener('click', kill);
    setTimeout(kill, 5200);
    while (stack.children.length > 3) stack.removeChild(stack.firstChild);
  }

  /* ---------- рычаги ---------- */

  function setMode(mode) {
    state.mode = mode;
    if (mode === 'release') {
      if (!state.release) state.release = state.releases[1] ? state.releases[1].id : '';
      if (state.intake) {
        state.intake = false;
        toast('Приём из Triage закрыт', 'Режим Релиз: скоуп не пополняется сам (ручной перенос возможен)', 'warning');
      }
    } else {
      state.release = '';
      state.intake = true;
    }
    state.prerelease.stage = 'idle';
    render();
  }

  function setRelease(id) {
    state.release = id;
    state.mode = id ? 'release' : 'kanban';
    state.prerelease.stage = 'idle';
    if (id) state.intake = false;
    render();
  }

  function toggleStop() {
    state.stop = !state.stop;
    toast(state.stop ? 'Стоп включён' : 'Стоп снят',
      state.stop ? 'Этапы не берут новые карточки; текущие доделывают этап' : 'Этапы снова берут карточки из очереди',
      state.stop ? 'danger' : 'success');
    render();
  }

  function toggleAuto(key) {
    state.autos[key] = !state.autos[key];
    var labels = { push: 'Авто-пуш', merge: 'Авто-мерж ПР', retries: 'Авто-ретраи', failover: 'Failover модели' };
    toast(labels[key] + ': ' + (state.autos[key] ? 'вкл' : 'выкл'),
      key === 'merge' ? 'Кнопка «Смержить» в Pre-release ' + (state.autos[key] ? 'недоступна' : 'доступна вручную') : 'Рычаг доски (мок)',
      'accent');
    render();
  }

  function onLever(lever) {
    if (lever === 'mode') setMode(state.mode === 'kanban' ? 'release' : 'kanban');
    else if (lever === 'intake') { state.intake = !state.intake; toast('Приём из Triage: ' + (state.intake ? 'открыт' : 'закрыт'), 'Рычаг доски (мок)', 'accent'); render(); }
    else if (lever === 'manual') { state.manual = !state.manual; toast('Ручной режим: ' + (state.manual ? 'включён' : 'выключен'), state.manual ? 'owner-этапы ждут решения оркестратора' : 'пресеты работают без owner-этапов', 'accent'); render(); }
    else if (lever === 'stop') toggleStop();
  }

  /* ---------- фильтры ---------- */

  function applyFilters() {
    TYPE_FILTERS.forEach(function (k) {
      state.filters[k] = $$('[data-filter="' + k + '"]:checked').map(function (i) { return i.value; });
    });
    $('#filter-pop').open = false;
    renderColumns(); renderFilterBar(); renderFilterCount(); renderFooter();
  }

  function resetFilters() {
    TYPE_FILTERS.forEach(function (k) { state.filters[k] = []; });
    $$('[data-filter]').forEach(function (i) { i.checked = false; });
    renderColumns(); renderFilterBar(); renderFilterCount(); renderFooter();
  }

  function removeFilter(key, value) {
    state.filters[key] = state.filters[key].filter(function (v) { return v !== value; });
    var box = $('[data-filter="' + key + '"][value="' + value + '"]');
    if (box) box.checked = false;
    renderColumns(); renderFilterBar(); renderFilterCount(); renderFooter();
  }

  /* ---------- перенос карточек ---------- */

  function canMove(card, to) {
    if (to === card.columnId) return true;
    if (card.columnId === 'archive') {
      toast('Archive', 'Из Archive карточки не возвращаются', 'warning');
      return false;
    }
    if (to === 'archive' && card.columnId !== 'done') {
      toast('Archive', 'В Archive переносятся только карточки из Done', 'warning');
      return false;
    }
    if (card.columnId === 'triage' && !state.intake) {
      toast('Приём из Triage закрыт', 'Включи «Приём из Triage», чтобы забрать карточку', 'warning');
      return false;
    }
    if (state.stop && has(['in_progress', 'review', 'testing'], to)) {
      toast('Стоп включён', 'Этапы не берут новые карточки', 'danger');
      return false;
    }
    if (state.release && has(STAGE_COLS, to) && card.release !== state.release) {
      toast('Вне скоупа релиза', card.id + ' не входит в ' + state.release, 'warning');
      return false;
    }
    if (to === 'done') {
      if (!window.confirm('Перенос ' + card.id + ' в Done вне релизного пути? Действие запишется как manual_override.')) return false;
      card.manualOverride = true;
    }
    return true;
  }

  function moveTo(id, to, beforeId, silent) {
    var card = cardById(id);
    if (!card) return;
    var arr = state.cards;
    var i = arr.indexOf(card);
    if (i >= 0) arr.splice(i, 1);
    card.columnId = to;
    if (beforeId) {
      var target = cardById(beforeId);
      var j = arr.indexOf(target);
      arr.splice(j < 0 ? arr.length : j, 0, card);
    } else {
      var last = -1;
      arr.forEach(function (c, k) { if (c.columnId === to) last = k; });
      arr.splice(last + 1, 0, card);
    }
    if (!silent) render();
  }

  function tryMove(card, to, beforeId) {
    var toCol = colById(to);
    if (!toCol) return;
    if (!canMove(card, to)) return;
    moveTo(card.id, to, beforeId, true);
    render();
    toast('Карточка перенесена', card.id + ' → ' + toCol.title, 'accent');
  }

  /* ---------- DnD ---------- */

  function clearDropMarks() {
    $$('.col-body.is-drop, .sb-cards.is-drop, .sb-flyout-list.is-drop').forEach(function (n) { n.classList.remove('is-drop'); });
    $$('.d1-drop-line').forEach(function (n) { n.remove(); });
    dropCtx = null;
  }

  function clearDrag() {
    state.drag = null;
    lastDragEnd = Date.now();
    $$('.task-card.is-dragging').forEach(function (n) { n.classList.remove('is-dragging'); });
    clearDropMarks();
  }

  function onDragStart(e) {
    var cardEl = e.target.closest && e.target.closest('.task-card');
    if (!cardEl || cardEl.getAttribute('draggable') === 'false') return;
    var card = cardById(cardEl.dataset.card);
    if (!card) return;
    state.drag = { id: card.id, from: card.columnId };
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', card.id);
    }
    var el = cardEl;
    setTimeout(function () { el.classList.add('is-dragging'); }, 0);
  }

  function zoneItems(zone) {
    return Array.prototype.slice.call(zone.children).filter(function (el) {
      return el.classList.contains('task-card') || el.classList.contains('d1-epic');
    });
  }

  function updateDropLine(e) {
    if (!dropCtx) return;
    var zone = dropCtx.zone;
    var items = zoneItems(zone);
    var before = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.classList.contains('is-dragging') || it.querySelector('.is-dragging')) continue;
      var r = it.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { before = it; break; }
    }
    if (before) zone.insertBefore(dropCtx.line, before);
    else zone.appendChild(dropCtx.line);
    var beforeId = null;
    if (before) {
      var inner = before.hasAttribute('data-card') ? before : before.querySelector('[data-card]');
      beforeId = inner ? inner.getAttribute('data-card') : null;
    }
    dropCtx.beforeId = beforeId;
  }

  function onDragOver(e) {
    if (!state.drag) return;
    var zone = e.target.closest && e.target.closest('[data-drop]');
    if (!zone) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (!dropCtx || dropCtx.zone !== zone) {
      clearDropMarks();
      zone.classList.add('is-drop');
      var line = document.createElement('div');
      line.className = 'd1-drop-line';
      dropCtx = { zone: zone, colId: zone.getAttribute('data-drop'), line: line, beforeId: null };
      zone.appendChild(line);
    }
    updateDropLine(e);
  }

  function onDragLeave(e) {
    if (!state.drag || !dropCtx) return;
    var zone = dropCtx.zone;
    if (e.target !== zone && !zone.contains(e.target)) return;
    if (zone.contains(e.relatedTarget)) return;
    zone.classList.remove('is-drop');
    dropCtx.line.remove();
    dropCtx = null;
  }

  function onDrop(e) {
    if (!state.drag || !dropCtx) return;
    e.preventDefault();
    var id = state.drag.id;
    var to = dropCtx.colId;
    var beforeId = dropCtx.beforeId;
    clearDropMarks();
    var card = cardById(id);
    if (card) tryMove(card, to, beforeId === id ? null : beforeId);
    state.drag = null;
  }

  /* ---------- клики и клавиатура ---------- */

  function onDocClick(e) {
    var actionEl = e.target.closest && e.target.closest('[data-action]');
    if (actionEl) {
      var action = actionEl.getAttribute('data-action');
      e.preventDefault();
      if (action === 'fold') { toggleIn(state.collapsed, actionEl.getAttribute('data-col')); renderColumns(); return; }
      if (action === 'new-card') {
        var col = colById(actionEl.getAttribute('data-col'));
        toast('Новая карточка', 'Форма создания - срез D2 (drawer). Колонка: ' + (col ? col.title : '—'), 'accent');
        return;
      }
      if (action === 'prerelease-main') { onPreReleaseMain(); return; }
      if (action === 'toggle-merges') { toggleMerges(); return; }
      if (action === 'sb-state') { setSidebarState(actionEl.getAttribute('data-sb')); return; }
      if (action === 'view-board') { setView('board'); return; }
      if (action === 'lever') { onLever(actionEl.getAttribute('data-lever')); return; }
      if (action === 'remove-filter') { removeFilter(actionEl.getAttribute('data-key'), actionEl.getAttribute('data-value')); return; }
      if (action === 'reset-filters') { resetFilters(); return; }
      if (action === 'project') { toast('Workspace', 'Текущий проект: ' + M.project + ' (контекст сессии DSH)', 'accent'); return; }
      if (action === 'notifications') { toast('Центр уведомлений', '3 непрочитанных: CI красный на ПР, k4618 ждёт решения, k4708 в Triage', 'accent'); return; }
      return;
    }

    var cardEl = e.target.closest && e.target.closest('.task-card');
    if (cardEl && !state.drag && Date.now() - lastDragEnd > 250) {
      var card = cardById(cardEl.getAttribute('data-card'));
      if (!card) return;
      if (card.stack) { toggleEpic(card.id); return; }
      var c = colById(card.columnId);
      toast(card.id + ' · ' + STATUS[card.status], card.title + ' · ' + c.title + ' · ' + card.agent + ' · ~' + card.estimate + ' мин', 'accent');
    }
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      if (state.sidebarState !== 'collapsed') { setSidebarState('collapsed'); return; }
      var fp = $('#filter-pop');
      if (fp && fp.open) { fp.open = false; return; }
      return;
    }
    var cardEl = e.target.closest && e.target.closest('.task-card');
    if (!cardEl) return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      var card = cardById(cardEl.getAttribute('data-card'));
      if (!card) return;
      var order = state.columns.map(function (c) { return c.id; });
      var i = order.indexOf(card.columnId);
      var j = e.key === 'ArrowRight' ? Math.min(order.length - 1, i + 1) : Math.max(0, i - 1);
      if (j !== i) tryMove(card, order[j], null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      var c2 = cardById(cardEl.getAttribute('data-card'));
      if (!c2) return;
      if (c2.stack) { toggleEpic(c2.id); }
      else {
        var col = colById(c2.columnId);
        toast(c2.id + ' · ' + STATUS[c2.status], c2.title + ' · ' + col.title + ' · ' + c2.agent, 'accent');
      }
    }
  }

  /* ---------- Pre-release ---------- */

  function toggleMerges() {
    state.prerelease.blocked = !state.prerelease.blocked;
    toast(state.prerelease.blocked ? 'Мержи заблокированы' : 'Мержи разблокированы',
      state.prerelease.blocked ? 'Скоуп релиза заморожен до снятия блокировки' : 'Можно пушить и мержить релиз',
      state.prerelease.blocked ? 'warning' : 'success');
    render();
  }

  function onPreReleaseMain() {
    var pr = state.prerelease;
    var rel = releaseObj();
    if (!rel.id || !rel.locked) { toast('Скоуп не закреплён', 'Закрепи скоуп релиза, чтобы запустить проверки', 'warning'); return; }
    if (pr.blocked) { toast('Мержи заблокированы', 'Сними блокировку мержей', 'warning'); return; }

    if (pr.stage === 'idle') {
      pr.stage = 'checks-running';
      render();
      toast('Проверки запущены', 'tests · guard · lint на релизной ветке', 'accent');
      setTimeout(function () {
        pr.stage = 'checks-green';
        render();
        toast('Проверки зелёные', 'tests 1200 passed / 0 failed · guard ok · lint ok', 'success');
      }, 1100);
    } else if (pr.stage === 'checks-green') {
      if (state.manual && !window.confirm('Ручной режим: залить релизную ветку?')) return;
      pr.stage = 'pushed';
      render();
      toast('Релиз залит', 'release/rel-17.12 → origin (пуш)', 'accent');
    } else if (pr.stage === 'pushed') {
      pr.stage = 'pr';
      render();
      toast('ПР создан', 'PR #42 · release/rel-17.12 → dev', 'accent');
    } else if (pr.stage === 'pr') {
      pr.stage = 'merged';
      moveTo('k4700', 'done', null, true);
      render();
      toast('Релиз смержен', 'PR #42 merged · k4700 → Done', 'success');
    }
  }

  /* ---------- рендер и старт ---------- */

  function render() {
    syncToolbar();
    renderColumns();
    renderReleaseLine();
    $('#stop-line').hidden = !state.stop;
    renderFooter();
    renderFilterBar();
    renderSidebar();
    renderViews();
  }

  function bind() {
    $('#release-select').addEventListener('change', function (e) { setRelease(e.target.value); });
    $('#mode-seg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });
    $('#intake-switch').addEventListener('change', function (e) { state.intake = e.target.checked; render(); });
    $('#manual-switch').addEventListener('change', function (e) { state.manual = e.target.checked; render(); });
    $('#stop-btn').addEventListener('click', toggleStop);
    $$('.tool-chip[data-auto]').forEach(function (b) {
      b.addEventListener('click', function () { toggleAuto(b.getAttribute('data-auto')); });
    });
    $('#search-input').addEventListener('input', function (e) {
      state.search = e.target.value.trim();
      renderColumns(); renderFooter();
    });
    $('#search-clear').addEventListener('click', function () {
      $('#search-input').value = '';
      state.search = '';
      renderColumns(); renderFooter();
    });
    $('#filter-apply').addEventListener('click', applyFilters);
    $('#filter-reset').addEventListener('click', resetFilters);
    $('#theme-toggle').addEventListener('click', toggleTheme);
    $('#view-toggle').addEventListener('click', function () { setView(state.view === 'sidebar' ? 'board' : 'sidebar'); });
    $('#tick-report').addEventListener('click', function () {
      var wip = cardsIn('in_progress').length;
      toast('Отчёт тика', 'тик 41 с · карточек ' + state.cards.length + ' · в работе ' + wip + ' · пул ' + M.pool.busy + '/' + M.pool.total + ' · spawn решений 1 · guard ok · ошибок 0', 'success');
    });
    $('#tabs').addEventListener('click', function (e) {
      var a = e.target.closest('[data-tab]');
      if (!a) return;
      e.preventDefault();
      setTab(a.getAttribute('data-tab'));
    });
    $$('.app-profile-link').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var d = a.closest('details');
        if (d) d.open = false;
        toast(a.getAttribute('data-profile') === 'settings' ? 'Настройки' : 'Уведомления', 'Экран - срез D3/D4; каркас и табы уже работают', 'accent');
      });
    });

    document.addEventListener('click', onDocClick);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('dragend', clearDrag);
    document.addEventListener('keydown', onKeydown);
  }

  /* Демо-параметры для проверок и прямых ссылок: ?view=sidebar&sb=done&theme=dark&epic=open */
  function readParams() {
    try {
      var p = new URLSearchParams(window.location.search);
      var theme = p.get('theme');
      if (theme === 'dark' || theme === 'light') state.theme = theme;
      if (p.get('view') === 'sidebar') { state.view = 'sidebar'; state.tab = 'board'; }
      var sb = p.get('sb');
      if (sb && ['collapsed', 'triage', 'done', 'archive'].indexOf(sb) >= 0) state.sidebarState = sb;
      if (p.get('epic') === 'open') state.epicOpen = ['k4618'];
    } catch (e) { /* старый браузер без URLSearchParams */ }
  }

  readTheme();
  readParams();
  applyTheme();
  bind();
  render();
})();

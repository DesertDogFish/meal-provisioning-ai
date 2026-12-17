/* D2 · drawer карточки (S3) панели оркестратора - k4755.
   Мок-данные и интерактив без бэкенда: табы, явный Save описания,
   комментарии с ack и «прочитано N/M», история с подгрузкой, вложения
   drop/preview, кнопки этапа, обе темы.
   Строки истории - доверенная разметка макета; ввод пользователя
   (комментарии) экранируется esc(). */
(function () {
  'use strict';

  var LIMITS = { files: 10, sizeMb: 5, comment: 2000 };
  var ME = 'coder-2q';
  var STATUS = {
    running: 'работает',
    suspended: 'приостановлена',
    blocked: 'заблокирована',
    waiting: 'ждёт',
    done: 'готово',
    failed: 'сбой'
  };
  var TABS = ['description', 'comments', 'history', 'attachments'];

  /* ---------- мок-данные карточки ---------- */

  var CARD = {
    id: 'k4687',
    type: 'feat',
    priority: 'P1',
    size: 'C3',
    status: 'running',
    title: 'Флоу + store: событие двигает карточку, позиция переживает перезагрузку',
    agent: 'coder-2q',
    agentAv: '2q',
    agentLive: 'running · edit · 12 мин назад',
    model: 'SubQ Savant 1.4',
    release: 'rel-17.12',
    parent: { id: 'k4618', title: 'оркестратор как плагин' },
    forecast: '~21 мин',
    k: '10.2',
    due: { iso: '2026-12-19', label: '19.12.2026' },
    tags: ['ui', 'store', 'flow'],
    commit: 'a1f3c2e',
    pr: '#4821',
    prev: { id: 'k4686', reason: 'k4686 ещё не в Pre-release' },
    next: { id: 'k4688' },
    description: [
      '## Что меняем',
      '- card.moved двигает карточку между колонками',
      '- store сохраняет позицию после перезагрузки',
      '- зона DnD подсвечивается accent-soft',
      '',
      '## Как проверить',
      '1. Перетащить k4687 из In Progress в Review',
      '2. Обновить панель - карточка на месте',
      '3. Вернуть карточку в In Progress, если статус не running'
    ].join('\n')
  };

  var COMMENTS = [
    {
      author: 'lead',
      av: 'LD',
      accent: true,
      time: '41 мин назад',
      required: true,
      readers: ['lead', 'coder-1m'],
      total: 3,
      text: 'DnD-подсветка зоны только accent-soft, фон колонки не меняем.'
    },
    {
      author: 'coder-1m',
      av: '1m',
      ring: true,
      time: '20 мин назад',
      required: false,
      readers: [],
      total: 0,
      text: 'Перенёс k4687 в Review. CI зелёный, t_code - 22 мин, жду 1024 px.'
    },
    {
      author: 'lead',
      av: 'LD',
      accent: true,
      time: '12 мин назад',
      required: true,
      readers: ['lead'],
      total: 3,
      text: 'Не мержим до зелёного CI по main. Расхождение с планом - верни в In Progress.'
    }
  ];

  /* Новые сверху; старые подгружаются прокруткой вниз. */
  var HISTORY = [
    { icon: 'i-check', tone: 't-ok', text: 'CI: прогон <span class="mono">#4821</span> зелёный · <span class="mono">k4687</span>', time: '14:32 · ci' },
    { icon: 'i-commit', tone: 't-ok', text: 'Коммит <span class="code">a1f3c2e</span> - «store: card.moved» · <span class="mono">k4687</span>', time: '14:28 · coder-2q' },
    { icon: 'i-arrow-right', tone: 't-accent', text: 'Переход Todo → In Progress · <span class="mono">k4687</span>', time: '14:12 · lead' },
    { icon: 'i-clock', tone: '', text: 'Замер t_code - 22 мин · <span class="mono">k4687</span>', time: '13:55 · lead' },
    { icon: 'i-play', tone: '', text: 'Агент coder-2q взял карточку', time: '13:40 · coder-2q' },
    { icon: 'i-message', tone: '', text: 'Комментарий «DnD-подсветка только accent-soft» · <span class="mono">k4687</span>', time: '13:36 · lead' },
    { icon: 'i-check', tone: 't-ok', text: 'Прочтение обязательного комментария подтверждено · 3/3', time: '13:34 · coder-2q' },
    { icon: 'i-plus', tone: 't-accent', text: 'Карточка создана из эпика <a class="link" href="09-epic-stack.html">k4618</a>', time: '13:32 · lead' },
    { icon: 'i-lock', tone: 't-warn', text: 'blocked: ждём ответ провайдера модели', time: '12:58 · tick' },
    { icon: 'i-key', tone: '', text: 'Блокировка снята: провайдер ответил', time: '12:40 · tick' },
    { icon: 'i-message', tone: '', text: 'Ревью: вернул из Review - нет чисел прогона', time: '11:52 · reviewer-1' },
    { icon: 'i-arrow-left', tone: 't-accent', text: 'Переход Review → In Progress · <span class="mono">k4687</span>', time: '11:50 · reviewer-1' },
    { icon: 'i-check', tone: 't-ok', text: 'Тесты: 42 passed / 0 failed · <span class="mono">k4687</span>', time: '11:34 · coder-2q' },
    { icon: 'i-arrow-right', tone: 't-accent', text: 'Переход In Progress → Review · <span class="mono">k4687</span>', time: '11:02 · coder-2q' },
    { icon: 'i-play', tone: '', text: 'Агент coder-2q взял карточку', time: '10:12 · coder-2q' },
    { icon: 'i-layers', tone: '', text: 'Дочерняя карточка эпика k4618 · ордер 1', time: '09:48 · lead' }
  ];

  /* Превью-картинки вложений - SVG-заглушки макета. */
  var ART = {
    board: '<svg viewBox="0 0 96 96" aria-hidden="true">' +
      '<rect width="96" height="96" fill="var(--bg)"/>' +
      '<rect width="96" height="16" fill="var(--surface)"/>' +
      '<rect x="6" y="5" width="20" height="6" rx="3" fill="var(--accent-soft)"/>' +
      '<rect x="36" y="6" width="10" height="4" rx="2" fill="var(--border)"/>' +
      '<rect x="50" y="6" width="10" height="4" rx="2" fill="var(--border)"/>' +
      '<rect x="6" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>' +
      '<rect x="11" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>' +
      '<rect x="11" y="36" width="15" height="17" rx="3" fill="var(--bg)" stroke="var(--border)"/>' +
      '<rect x="11" y="58" width="15" height="14" rx="3" fill="var(--bg)" stroke="var(--border)"/>' +
      '<rect x="12" y="38" width="3" height="13" rx="1.5" fill="var(--type-feat-strip)"/>' +
      '<rect x="36" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>' +
      '<rect x="41" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>' +
      '<rect x="41" y="36" width="15" height="19" rx="3" fill="var(--bg)" stroke="var(--border)"/>' +
      '<rect x="42" y="38" width="3" height="15" rx="1.5" fill="var(--type-process-strip)"/>' +
      '<rect x="41" y="60" width="15" height="15" rx="3" fill="var(--bg)" stroke="var(--border)"/>' +
      '<rect x="66" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>' +
      '<rect x="71" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>' +
      '<rect x="71" y="36" width="15" height="16" rx="3" fill="var(--bg)" stroke="var(--border)"/>' +
      '<rect x="72" y="38" width="3" height="12" rx="1.5" fill="var(--type-ci-strip)"/>' +
      '</svg>',
    chart: '<svg viewBox="0 0 96 96" aria-hidden="true">' +
      '<rect width="96" height="96" fill="var(--bg)"/>' +
      '<rect x="8" y="14" width="80" height="68" rx="6" fill="var(--surface)" stroke="var(--border)"/>' +
      '<rect x="14" y="22" width="26" height="4" rx="2" fill="var(--border)"/>' +
      '<path d="M14 62 L28 52 L40 57 L52 44 L64 48 L82 32" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="82" cy="32" r="2.5" fill="var(--accent)"/>' +
      '<rect x="14" y="70" width="8" height="6" rx="2" fill="var(--accent-soft)"/>' +
      '<rect x="26" y="68" width="8" height="8" rx="2" fill="var(--accent-soft)"/>' +
      '<rect x="38" y="71" width="8" height="5" rx="2" fill="var(--accent-soft)"/>' +
      '<rect x="50" y="66" width="8" height="10" rx="2" fill="var(--accent-soft)"/>' +
      '<rect x="62" y="73" width="8" height="3" rx="1.5" fill="var(--accent-soft)"/>' +
      '</svg>',
    drawer: '<svg viewBox="0 0 96 96" aria-hidden="true">' +
      '<rect width="96" height="96" fill="var(--bg)"/>' +
      '<rect width="96" height="96" fill="var(--overlay)"/>' +
      '<path d="M44 0 H96 V96 H44 Z" fill="var(--surface)"/>' +
      '<rect x="50" y="10" width="30" height="5" rx="2.5" fill="var(--border)"/>' +
      '<rect x="50" y="21" width="40" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>' +
      '<rect x="50" y="31" width="38" height="18" rx="3" fill="var(--bg)"/>' +
      '<rect x="50" y="55" width="38" height="1" fill="var(--border)"/>' +
      '<rect x="50" y="62" width="30" height="4" rx="2" fill="var(--border)"/>' +
      '<rect x="50" y="70" width="24" height="4" rx="2" fill="var(--border)"/>' +
      '<rect x="50" y="82" width="16" height="7" rx="3" fill="var(--accent-soft)"/>' +
      '</svg>',
    file: '<svg viewBox="0 0 96 96" aria-hidden="true">' +
      '<rect width="96" height="96" fill="var(--bg)"/>' +
      '<rect x="26" y="18" width="44" height="60" rx="6" fill="var(--surface)" stroke="var(--border)"/>' +
      '<rect x="34" y="32" width="28" height="4" rx="2" fill="var(--border)"/>' +
      '<rect x="34" y="42" width="20" height="4" rx="2" fill="var(--border)"/>' +
      '</svg>'
  };

  var ATTACHMENTS = [
    { name: 'board.png', size: '248 КБ', art: 'board' },
    { name: 'chart.png', size: '96 КБ', art: 'chart' },
    { name: 'drawer.png', size: '132 КБ', art: 'drawer' }
  ];

  /* ---------- состояние ---------- */

  var state = {
    tab: 'description',
    theme: 'light',
    role: 'agent',
    saved: CARD.description,
    savedAt: '14:31',
    comments: COMMENTS.map(function (c) {
      return {
        author: c.author, av: c.av, accent: !!c.accent, ring: !!c.ring,
        time: c.time, required: c.required, readers: c.readers.slice(),
        total: c.total, text: c.text
      };
    }),
    attachments: ATTACHMENTS.map(function (a) { return { name: a.name, size: a.size, art: a.art }; }),
    readersOpen: [],
    historyShown: 5,
    historyLoading: false,
    forceEmptyAttachments: false,
    drawerOpen: true,
    lightbox: null
  };

  /* ---------- хелперы ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Мини-разметка комментария: код в обратных кавычках и **жирный**. */
  function fmt(text) {
    return esc(text)
      .replace(/\x60([^\x60]+)\x60/g, '<span class="code">$1</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function initials(name) {
    var parts = name.split(/[-_\s]+/).filter(Boolean);
    if (parts.length > 1) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  function nowLabel() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  function formatSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';
    return Math.max(1, Math.round(bytes / 1024)) + ' КБ';
  }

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

  /* ---------- шапка и мета ---------- */

  function renderTop() {
    $('#drawer-top').innerHTML =
      '<span class="drawer-id">' + esc(CARD.id) + '</span>' +
      '<span class="type-chip" data-type="' + esc(CARD.type) + '">' + esc(CARD.type) + '</span>' +
      '<span class="crit"><i class="crit-dot" data-priority="' + esc(CARD.priority) + '" aria-hidden="true"></i>' + esc(CARD.priority) + '</span>' +
      '<span class="c-badge">' + esc(CARD.size) + '</span>' +
      '<i class="i status-i status-i--lg" data-status="' + esc(CARD.status) + '" role="img" aria-label="Статус: ' + esc(STATUS[CARD.status]) + '"></i>';
    $('#drawer-title').textContent = CARD.title;
    document.title = 'Карточка ' + CARD.id + ' · Оркестратор';
  }

  function metaItem(label, value) {
    return '<div class="meta-item"><span class="meta-label">' + label + '</span><span class="meta-value">' + value + '</span></div>';
  }

  function renderMeta() {
    var tags = CARD.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
    var nav = '<span class="nav-pair">' +
      '<span class="btn-icon is-disabled tip" role="img" tabindex="0" data-tip="Предыдущая недоступна: ' + esc(CARD.prev.reason) + '" aria-label="Предыдущая карточка недоступна"><i class="i i-lock" aria-hidden="true"></i></span>' +
      '<button class="btn-icon tip" type="button" data-nav="next" data-tip="Следующая: ' + esc(CARD.next.id) + '" aria-label="Следующая карточка: ' + esc(CARD.next.id) + '"><i class="i i-arrow-right" aria-hidden="true"></i></button>' +
      '</span>';

    $('#drawer-meta').innerHTML =
      '<div class="meta-item"><span class="meta-label">Агент</span>' +
        '<span class="meta-value meta-value--stack">' +
          '<span class="agent-identity"><span class="av-ring is-running" aria-hidden="true"><span class="av">' + esc(CARD.agentAv) + '</span></span><span>' + esc(CARD.agent) + '</span></span>' +
          '<span class="agent-live"><span class="agent-live-dot" aria-hidden="true"></span>' + esc(CARD.agentLive) + '</span>' +
        '</span>' +
      '</div>' +
      metaItem('Модель', esc(CARD.model)) +
      metaItem('Релиз', '<span class="mono">' + esc(CARD.release) + '</span>') +
      metaItem('Родитель', '<a class="link" href="09-epic-stack.html"><span class="mono">' + esc(CARD.parent.id) + '</span> · ' + esc(CARD.parent.title) + '</a>') +
      metaItem('Прогноз', esc(CARD.forecast) + ' <span class="muted">· k ' + esc(CARD.k) + '</span>') +
      metaItem('Дедлайн', '<i class="i i-calendar" aria-hidden="true"></i><time datetime="' + esc(CARD.due.iso) + '">' + esc(CARD.due.label) + '</time>') +
      metaItem('Ссылки', '<span class="meta-links">' +
        '<a class="link" href="#commit" data-mock-link="коммит среза ' + esc(CARD.commit) + '"><i class="i i-commit" aria-hidden="true"></i><span class="mono">' + esc(CARD.commit) + '</span></a>' +
        '<a class="link" href="#pr" data-mock-link="ПР ' + esc(CARD.pr) + '"><i class="i i-link" aria-hidden="true"></i>ПР ' + esc(CARD.pr) + '</a>' +
      '</span>') +
      metaItem('Соседние', nav) +
      '<div class="meta-tags"><span class="meta-label">Теги</span>' + tags + '</div>';
  }

  /* ---------- описание ---------- */

  function descriptionDirty() {
    return $('#md-area').value !== state.saved;
  }

  function updateDescriptionUI() {
    var area = $('#md-area');
    var dirty = descriptionDirty();
    $('#save-desc').disabled = !dirty;
    $('#desc-dot').hidden = !dirty;
    var st = $('#save-state');
    st.className = 'save-state' + (dirty ? ' is-dirty' : '');
    st.innerHTML = dirty
      ? '<i class="i i-alert" aria-hidden="true"></i>Не сохранено · есть изменения'
      : '<i class="i i-check" aria-hidden="true"></i>Сохранено · ' + esc(state.savedAt);
    $('#md-hint').textContent = 'Markdown · ' + area.value.split('\n').length + ' строк';
  }

  function saveDescription() {
    state.saved = $('#md-area').value;
    state.savedAt = nowLabel();
    updateDescriptionUI();
    toast('Описание сохранено', 'card_update · description', 'success');
  }

  function resetDescription() {
    $('#md-area').value = state.saved;
    updateDescriptionUI();
    toast('Правки сброшены', 'Вернулось сохранённое описание', 'accent');
  }

  function insertMarkdown(kind) {
    var area = $('#md-area');
    var start = area.selectionStart;
    var end = area.selectionEnd;
    var value = area.value;
    var sel = value.slice(start, end);

    if (kind === 'list') {
      var lineStart = value.lastIndexOf('\n', start - 1) + 1;
      var chunk = value.slice(lineStart, end);
      var prefixed = chunk.split('\n').map(function (line) { return '- ' + line; }).join('\n');
      area.value = value.slice(0, lineStart) + prefixed + value.slice(end);
      area.focus();
      updateDescriptionUI();
      return;
    }

    var before = '';
    var after = '';
    var fallback = 'текст';
    if (kind === 'bold') { before = '**'; after = '**'; }
    else if (kind === 'italic') { before = '_'; after = '_'; }
    else if (kind === 'code') { before = '\x60'; after = '\x60'; fallback = 'код'; }
    else if (kind === 'link') { before = '['; after = '](https://)'; fallback = 'ссылка'; }

    var insert = sel || fallback;
    area.value = value.slice(0, start) + before + insert + after + value.slice(end);
    area.focus();
    area.selectionStart = start + before.length;
    area.selectionEnd = start + before.length + insert.length;
    updateDescriptionUI();
  }

  /* ---------- комментарии ---------- */

  function renderComments() {
    $('#comment-list').innerHTML = state.comments.map(function (c, i) { return commentHTML(c, i); }).join('');
    $('#comments-count').textContent = state.comments.length;
    $('#comments-title').textContent = 'Лента · ' + state.comments.length;
  }

  function avatarHTML(c) {
    if (c.ring) return '<span class="av-ring is-running" aria-hidden="true"><span class="av">' + esc(c.av) + '</span></span>';
    return '<span class="av' + (c.accent ? ' av--accent' : '') + '" aria-hidden="true">' + esc(c.av) + '</span>';
  }

  function readersHTML(c) {
    var rows = c.readers.map(function (name) {
      return '<span class="reader"><span class="av av--accent" aria-hidden="true">' + esc(initials(name)) + '</span>' + esc(name) + '<i class="i i-check" aria-hidden="true"></i></span>';
    }).join('');
    var left = c.total - c.readers.length;
    var note = left > 0
      ? '<span class="reader-note">' + left + ' из ' + c.total + ' ещё не подтвердили прочтение</span>'
      : '<span class="reader-note">Прочитали все</span>';
    return '<div class="readers">' + rows + note + '</div>';
  }

  function commentHTML(c, i) {
    var expanded = state.readersOpen.indexOf(i) >= 0;
    var required = c.required ? '<span class="comment-required">обязательный к прочтению</span>' : '';
    var read = '';
    if (c.required) {
      var label = 'прочитано ' + c.readers.length + '/' + c.total;
      read = state.role === 'owner'
        ? '<button class="comment-read as-btn" type="button" data-readers="' + i + '" aria-expanded="' + expanded + '">' + label + '<i class="i i-chev-down" aria-hidden="true"></i></button>'
        : '<span class="comment-read">' + label + '</span>';
    }

    var extra = '';
    if (c.required && state.role === 'agent') {
      extra = c.readers.indexOf(ME) >= 0
        ? '<span class="comment-acked"><i class="i i-check" aria-hidden="true"></i>Прочтение подтверждено</span>'
        : '<button class="btn btn-secondary btn-sm ack-btn" type="button" data-ack="' + i + '"><i class="i i-check" aria-hidden="true"></i>Подтвердить прочтение</button>';
    }

    var readers = (state.role === 'owner' && expanded) ? readersHTML(c) : '';

    return '<article class="comment">' + avatarHTML(c) +
      '<div class="comment-body">' +
        '<div class="comment-head">' +
          '<span class="comment-author">' + esc(c.author) + '</span>' +
          '<span class="comment-time">' + esc(c.time) + '</span>' +
          required + read +
        '</div>' +
        '<p class="comment-text">' + fmt(c.text) + '</p>' +
        extra + readers +
      '</div></article>';
  }

  function ackComment(i) {
    var c = state.comments[i];
    if (!c || c.readers.indexOf(ME) >= 0) return;
    c.readers.push(ME);
    renderComments();
    toast('Прочтение подтверждено', 'card_ack · обязательный комментарий ' + (i + 1), 'success');
  }

  function toggleReaders(i) {
    var k = state.readersOpen.indexOf(i);
    if (k >= 0) state.readersOpen.splice(k, 1);
    else state.readersOpen.push(i);
    renderComments();
  }

  function setRole(role) {
    state.role = role;
    $$('#role-seg [data-role]').forEach(function (b) {
      var on = b.getAttribute('data-role') === role;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    renderComments();
  }

  function updateComposer() {
    var area = $('#comment-new');
    var len = area.value.length;
    $('#comment-count').textContent = len + ' / ' + LIMITS.comment;
    $('#comment-count').classList.toggle('is-over', len >= LIMITS.comment);
    $('#send-comment').disabled = area.value.trim().length === 0;
  }

  function sendComment(e) {
    e.preventDefault();
    var area = $('#comment-new');
    var text = area.value.trim();
    if (!text) return;
    var required = $('#requires-read').checked;
    state.comments.push({
      author: ME, av: '2q', ring: true, time: 'только что',
      required: required,
      readers: required ? [ME] : [],
      total: required ? 1 : 0,
      text: text
    });
    area.value = '';
    $('#requires-read').checked = false;
    updateComposer();
    renderComments();
    toast('Комментарий отправлен', 'card_comment' + (required ? ' · требует прочтения' : ''), 'success');
  }

  /* ---------- история ---------- */

  function renderHistory() {
    var shown = HISTORY.slice(0, state.historyShown);
    var more;
    if (state.historyShown < HISTORY.length) {
      more = '<li class="timeline-more">' + (state.historyLoading
        ? '<span class="timeline-more-state"><i class="i i-refresh" aria-hidden="true"></i>Загружаю старые события…</span>'
        : '<button class="btn btn-ghost btn-sm" type="button" data-more-history><i class="i i-arrow-down" aria-hidden="true"></i>Ещё ' + (HISTORY.length - state.historyShown) + ' старых</button>') + '</li>';
    } else {
      more = '<li class="timeline-more"><i class="i i-check" aria-hidden="true"></i>Это всё: ' + HISTORY.length + ' событий</li>';
    }
    $('#timeline').innerHTML = shown.map(function (h) {
      return '<li class="timeline-item ' + (h.tone || '') + '">' +
        '<span class="timeline-icon" aria-hidden="true"><i class="i ' + h.icon + '"></i></span>' +
        '<div class="timeline-body">' +
          '<p class="timeline-text">' + h.text + '</p>' +
          '<span class="timeline-time">' + esc(h.time) + '</span>' +
        '</div></li>';
    }).join('') + more;
  }

  function loadOlderHistory(force) {
    if (state.tab !== 'history' || state.historyLoading || state.historyShown >= HISTORY.length) return;
    if (!force) {
      var body = $('#drawer-body');
      if (body.scrollTop + body.clientHeight < body.scrollHeight - 60) return;
    }
    state.historyLoading = true;
    renderHistory();
    setTimeout(function () {
      state.historyShown = Math.min(HISTORY.length, state.historyShown + 4);
      state.historyLoading = false;
      renderHistory();
    }, 400);
  }

  /* ---------- вложения ---------- */

  function currentState() {
    if (state.tab !== 'attachments') return state.tab;
    var empty = state.forceEmptyAttachments || state.attachments.length === 0;
    return empty ? 'attachments-empty' : 'attachments';
  }

  function attachmentMedia(a) {
    if (a.src) return '<img src="' + esc(a.src) + '" alt="' + esc(a.name) + '">';
    return ART[a.art] || ART.file;
  }

  function renderAttachments() {
    var n = state.attachments.length;
    $('#attachments-count').textContent = n;
    $('#attach-count').textContent = n + ' из ' + LIMITS.files + ' файлов';
    $('#attach-grid').innerHTML = state.attachments.map(function (a, i) {
      return '<div class="thumb" data-index="' + i + '" title="' + esc(a.name + ' · ' + a.size) + '">' +
        attachmentMedia(a) +
        '<button class="thumb-remove" type="button" data-remove="' + i + '" aria-label="Удалить файл ' + esc(a.name) + '"><i class="i i-x" aria-hidden="true"></i></button>' +
        '</div>';
    }).join('');
    if (state.tab === 'attachments') document.documentElement.setAttribute('data-state', currentState());
  }

  function askRemoveAttachment(i) {
    var a = state.attachments[i];
    if (!a) return;
    openConfirm({
      title: 'Удалить вложение?',
      text: a.name + ' · ' + a.size + ' будет удалён из карточки.',
      actions: [
        { label: 'Отмена', cls: 'btn-secondary' },
        { label: 'Удалить', cls: 'btn-ghost-danger', onClick: function () { removeAttachment(i); } }
      ]
    });
  }

  function removeAttachment(i) {
    var a = state.attachments[i];
    if (!a) return;
    state.attachments.splice(i, 1);
    renderAttachments();
    toast('Вложение удалено', a.name, 'accent');
  }

  function addFiles(files) {
    var added = 0;
    Array.prototype.forEach.call(files, function (file) {
      if (state.attachments.length >= LIMITS.files) {
        toast('Лимит вложений', 'Не больше ' + LIMITS.files + ' файлов', 'warning');
        return;
      }
      if (file.size > LIMITS.sizeMb * 1024 * 1024) {
        toast('Файл больше 5 МБ', file.name, 'danger');
        return;
      }
      if (file.type.indexOf('image/') !== 0) {
        toast('Только картинки', file.name + ': PNG, JPG или SVG', 'warning');
        return;
      }
      state.attachments.push({
        name: file.name,
        size: formatSize(file.size),
        src: URL.createObjectURL(file)
      });
      added++;
    });
    if (!added) return;
    state.forceEmptyAttachments = false;
    if (state.tab !== 'attachments') setTab('attachments');
    renderAttachments();
    toast(added === 1 ? 'Вложение добавлено' : 'Добавлено файлов: ' + added, 'card_attach', 'success');
  }

  function openLightbox(i) {
    var a = state.attachments[i];
    if (!a) return;
    state.lightbox = i;
    $('#lightbox-media').innerHTML = attachmentMedia(a);
    $('#lightbox-caption').textContent = a.name + ' · ' + a.size;
    $('#lightbox').hidden = false;
    $('#lightbox-close').focus();
  }

  function closeLightbox() {
    state.lightbox = null;
    $('#lightbox').hidden = true;
  }

  /* ---------- подтверждения ---------- */

  var confirmCtx = null;

  function openConfirm(opts) {
    confirmCtx = opts;
    $('#confirm-title').textContent = opts.title;
    $('#confirm-text').textContent = opts.text;
    $('#confirm-actions').innerHTML = opts.actions.map(function (a, i) {
      return '<button class="btn ' + (a.cls || 'btn-secondary') + '" type="button" data-confirm="' + i + '">' + esc(a.label) + '</button>';
    }).join('');
    $('#confirm').hidden = false;
    var first = $('#confirm-actions [data-confirm]');
    if (first) first.focus();
  }

  function closeConfirm() {
    $('#confirm').hidden = true;
    confirmCtx = null;
  }

  /* ---------- drawer: открыть / закрыть ---------- */

  function openDrawer() {
    var drawer = $('#drawer');
    var backdrop = $('#backdrop');
    drawer.hidden = false;
    backdrop.hidden = false;
    void drawer.offsetWidth;
    drawer.classList.add('is-open');
    backdrop.classList.add('is-open');
    $('#reopen').hidden = true;
    state.drawerOpen = true;
  }

  function closeDrawer() {
    var drawer = $('#drawer');
    var backdrop = $('#backdrop');
    drawer.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    state.drawerOpen = false;
    setTimeout(function () {
      if (state.drawerOpen) return;
      drawer.hidden = true;
      backdrop.hidden = true;
      $('#reopen').hidden = false;
    }, 300);
  }

  function requestClose() {
    if (descriptionDirty()) {
      openConfirm({
        title: 'Несохранённые правки',
        text: 'Есть несохранённые правки - закрыть без сохранения?',
        actions: [
          { label: 'Отмена', cls: 'btn-secondary' },
          { label: 'Закрыть без сохранения', cls: 'btn-ghost-danger', onClick: function () {
            $('#md-area').value = state.saved;
            updateDescriptionUI();
            closeDrawer();
          } },
          { label: 'Сохранить', cls: 'btn-primary', onClick: function () {
            saveDescription();
            closeDrawer();
          } }
        ]
      });
      return;
    }
    closeDrawer();
  }

  /* ---------- табы ---------- */

  function setTab(tab, opts) {
    opts = opts || {};
    if (TABS.indexOf(tab) < 0) tab = 'description';
    state.tab = tab;
    document.documentElement.setAttribute('data-state', currentState());
    $$('#drawer-tabs .drawer-tab').forEach(function (b) {
      var on = b.getAttribute('data-tab') === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (!opts.keepScroll) $('#drawer-body').scrollTop = 0;
    if (tab === 'history') renderHistory();
    if (tab === 'attachments') renderAttachments();
  }

  /* ---------- параметры ссылки и тема ---------- */

  function readParams() {
    try {
      var p = new URLSearchParams(window.location.search);
      var theme = p.get('theme');
      if (theme === 'dark' || theme === 'light') state.theme = theme;
      var st = p.get('state');
      if (st === 'attachments-empty') {
        state.forceEmptyAttachments = true;
        state.tab = 'attachments';
      } else if (TABS.indexOf(st) >= 0) {
        state.tab = st;
      }
    } catch (e) { /* старый браузер без URLSearchParams */ }
  }

  function applyTheme() {
    var dark = state.theme === 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    $('#theme-icon').className = 'i ' + (dark ? 'i-sun' : 'i-moon');
    $('#theme-label').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
    $('#theme-toggle').setAttribute('aria-pressed', String(dark));
    var frame = $('#under-frame');
    var want = 'index.html?theme=' + state.theme;
    if (frame && frame.getAttribute('src') !== want) frame.setAttribute('src', want);
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
  }

  /* ---------- привязки ---------- */

  function bind() {
    $('#theme-toggle').addEventListener('click', toggleTheme);

    $('#drawer-close').addEventListener('click', requestClose);
    $('#backdrop').addEventListener('click', requestClose);
    $('#btn-cancel').addEventListener('click', requestClose);
    $('#reopen').addEventListener('click', openDrawer);
    $('#replay').addEventListener('click', function () {
      closeDrawer();
      setTimeout(openDrawer, 320);
    });

    $('#drawer-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]');
      if (b) setTab(b.getAttribute('data-tab'));
    });

    $('#drawer-tabs').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var tabs = $$('#drawer-tabs [data-tab]');
      var i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var j = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[j].focus();
      setTab(tabs[j].getAttribute('data-tab'));
    });

    /* описание */
    var area = $('#md-area');
    area.addEventListener('input', updateDescriptionUI);
    $('#save-desc').addEventListener('click', saveDescription);
    $('#md-reset').addEventListener('click', resetDescription);
    $$('[data-md]').forEach(function (b) {
      b.addEventListener('click', function () { insertMarkdown(b.getAttribute('data-md')); });
    });

    /* комментарии */
    $('#comment-list').addEventListener('click', function (e) {
      var ack = e.target.closest('[data-ack]');
      if (ack) { ackComment(Number(ack.getAttribute('data-ack'))); return; }
      var rd = e.target.closest('[data-readers]');
      if (rd) toggleReaders(Number(rd.getAttribute('data-readers')));
    });
    $('#role-seg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-role]');
      if (b) setRole(b.getAttribute('data-role'));
    });
    $('#comment-new').addEventListener('input', updateComposer);
    $('#composer').addEventListener('submit', sendComment);

    /* история */
    $('#drawer-body').addEventListener('scroll', function () { loadOlderHistory(false); });
    $('#timeline').addEventListener('click', function (e) {
      if (e.target.closest('[data-more-history]')) loadOlderHistory(true);
    });

    /* вложения */
    $('#attach-grid').addEventListener('click', function (e) {
      var rm = e.target.closest('[data-remove]');
      if (rm) { askRemoveAttachment(Number(rm.getAttribute('data-remove'))); return; }
      var thumb = e.target.closest('.thumb');
      if (thumb) openLightbox(Number(thumb.getAttribute('data-index')));
    });
    $$('[data-add-file]').forEach(function (b) {
      b.addEventListener('click', function () { $('#file-input').click(); });
    });
    $('#file-input').addEventListener('change', function (e) {
      addFiles(e.target.files);
      e.target.value = '';
    });
    var dz = $('#dropzone');
    dz.addEventListener('click', function () { $('#file-input').click(); });
    dz.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        $('#file-input').click();
      }
    });
    dz.addEventListener('dragover', function (e) {
      e.preventDefault();
      dz.classList.add('is-drag');
    });
    dz.addEventListener('dragleave', function () { dz.classList.remove('is-drag'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault();
      dz.classList.remove('is-drag');
      if (e.dataTransfer) addFiles(e.dataTransfer.files);
    });
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      if (!e.target.closest || !e.target.closest('#dropzone')) dz.classList.remove('is-drag');
    });

    /* просмотр вложения */
    $('#lightbox-close').addEventListener('click', closeLightbox);
    $('#lightbox').addEventListener('click', function (e) {
      if (e.target === this) closeLightbox();
    });

    /* подтверждения */
    $('#confirm-actions').addEventListener('click', function (e) {
      var b = e.target.closest('[data-confirm]');
      if (!b || !confirmCtx) return;
      var action = confirmCtx.actions[Number(b.getAttribute('data-confirm'))];
      closeConfirm();
      if (action && action.onClick) action.onClick();
    });
    $('#confirm').addEventListener('click', function (e) {
      if (e.target === this) closeConfirm();
    });

    /* демо-ссылки и соседние карточки */
    document.addEventListener('click', function (e) {
      var mock = e.target.closest('[data-mock-link]');
      if (mock) {
        e.preventDefault();
        toast('Демо-ссылка', mock.getAttribute('data-mock-link') + ' - в макете без перехода', 'accent');
        return;
      }
      var nav = e.target.closest('[data-nav]');
      if (nav) {
        toast('Соседняя карточка', CARD.next.id + ' · «Колонка Done: свёрнутый режим» - в макете одна карточка', 'accent');
      }
    });

    /* клавиатура */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('#lightbox').hidden) { closeLightbox(); return; }
      if (!$('#confirm').hidden) { closeConfirm(); return; }
      if (state.drawerOpen) requestClose();
    });
  }

  /* ---------- старт ---------- */

  readParams();
  applyTheme();
  renderTop();
  renderMeta();
  renderComments();
  renderHistory();
  renderAttachments();
  $('#md-area').value = state.saved;
  setTab(state.tab, { keepScroll: true });
  updateDescriptionUI();
  updateComposer();
  bind();
  document.documentElement.setAttribute('data-state', currentState());
})();

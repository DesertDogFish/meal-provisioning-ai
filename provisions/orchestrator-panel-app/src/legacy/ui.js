/* D1 · виртуальные действия макетов: состояния, тумблеры, скролл доски.
   Бэкенда нет: меняется только DOM. */
(function () {
  'use strict';

  var root = document.documentElement;
  var toastEl = null;
  var toastTimer = null;

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function nearest(el, sel) { return el && el.closest ? el.closest(sel) : null; }

  function showToast(text) {
    if (!text) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ui-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove('is-on'); }, 2100);
  }

  /* ---------- состояния экранов без перезагрузки ---------- */

  function applyStateFromUrl() {
    try {
      var url = new URL(window.location.href);
      var state = url.searchParams.get('state');
      if (state) root.setAttribute('data-state', state);
    } catch (err) {}
  }

  function initStateLinks() {
    applyStateFromUrl();
    window.addEventListener('popstate', applyStateFromUrl);

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = nearest(e.target, 'a[href]');
      if (!link || link.target || link.hasAttribute('download')) return;
      if (link.classList.contains('md-save')) return;

      var url;
      try { url = new URL(link.href, window.location.href); } catch (err) { return; }
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
      if (!url.searchParams.has('state')) return;

      e.preventDefault();
      var state = url.searchParams.get('state');
      root.setAttribute('data-state', state);
      try { window.history.pushState({ state: state }, '', url.href); } catch (err) {}
    });
  }

  /* ---------- стрелки горизонтальной прокрутки доски ---------- */

  function initBoardArrows() {
    $$('.board-viewport').forEach(function (viewport) {
      var scroll = $('.board-scroll', viewport);
      var prev = $('.board-arrow--prev', viewport);
      var next = $('.board-arrow--next', viewport);
      if (!scroll || !prev || !next) return;

      function maxScroll() {
        return Math.max(0, scroll.scrollWidth - scroll.clientWidth);
      }

      function update() {
        var overflow = maxScroll() > 2;
        prev.hidden = !overflow;
        next.hidden = !overflow;
        if (!overflow) return;
        prev.disabled = scroll.scrollLeft <= 1;
        next.disabled = scroll.scrollLeft >= maxScroll() - 1;
      }

      function step() {
        var first = $$('.column', scroll).filter(function (col) {
          return col.getBoundingClientRect().width > 40;
        })[0];
        return Math.max(240, Math.round((first ? first.getBoundingClientRect().width : 280) + 8));
      }

      function go(direction) {
        var left = direction * step();
        if (scroll.scrollBy) scroll.scrollBy({ left: left, behavior: 'smooth' });
        else scroll.scrollLeft += left;
      }

      prev.addEventListener('click', function () { go(-1); });
      next.addEventListener('click', function () { go(1); });
      scroll.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      document.addEventListener('change', function (e) {
        if (e.target && e.target.classList && e.target.classList.contains('col-toggle')) update();
      });
      window.addEventListener('load', update);
      if (window.MutationObserver) {
        new MutationObserver(function () { update(); }).observe(scroll, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden', 'class']
        });
      }
      update();
    });
  }

  /* ---------- нажимаемые кнопки и сегменты ---------- */

  function applyTheme(name) {
    var theme = name === 'Тёмная' ? 'dark' : name === 'Светлая' ? 'light'
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    root.setAttribute('data-theme', theme);
    var meta = $('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme);
  }

  function initPressed() {
    document.addEventListener('click', function (e) {
      var btn = nearest(e.target, 'button[aria-pressed]');
      if (!btn) return;
      var seg = nearest(btn, '.seg');

      if (seg) {
        $$('button[aria-pressed]', seg).forEach(function (b) {
          var on = b === btn;
          b.setAttribute('aria-pressed', String(on));
          b.classList.toggle('is-active', on);
        });
        if (seg.getAttribute('aria-label') === 'Тема') applyTheme(btn.textContent.trim());
        return;
      }

      var next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(next));
      if (btn.classList.contains('tool-chip')) {
        btn.classList.toggle('is-on', next);
      } else if (btn.classList.contains('is-on') || btn.classList.contains('is-off')) {
        btn.classList.toggle('is-on', next);
        btn.classList.toggle('is-off', !next);
      } else {
        btn.classList.toggle('is-active', next);
      }
    });
  }

  /* ---------- поиск и фильтры доски ---------- */

  function initSearchAndFilters() {
    document.addEventListener('click', function (e) {
      var clear = nearest(e.target, '.search-clear');
      if (clear) {
        var search = nearest(clear, '.search');
        var input = search ? $('input', search) : null;
        if (input) {
          input.value = '';
          input.focus();
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }

      var removeChip = nearest(e.target, '.filter-chip button');
      if (removeChip) {
        var chip = nearest(removeChip, '.filter-chip');
        if (chip) chip.remove();
        syncFilterCount();
        return;
      }

      var resetChips = nearest(e.target, '.filter-reset');
      if (resetChips) {
        $$('.filter-chip').forEach(function (c) { c.remove(); });
        syncFilterCount();
        return;
      }

      var filterAction = nearest(e.target, '.filter-panel-actions .btn');
      if (filterAction) {
        var panel = nearest(filterAction, '.filter-panel');
        var details = nearest(filterAction, 'details');
        if (filterAction.textContent.indexOf('Сбросить') >= 0) {
          if (panel) {
            $$('select', panel).forEach(function (s) { s.selectedIndex = 0; });
            $$('input[type="checkbox"]', panel).forEach(function (c) { c.checked = false; });
            var note = $('.filter-panel-note', panel);
            if (note) note.textContent = 'Активно: 0';
          }
          showToast('Фильтры сброшены');
        } else {
          showToast('Фильтры применены');
        }
        if (details) details.open = false;
      }
    });
  }

  function syncFilterCount() {
    var count = $$('.filter-chip').length;
    $$('.filter-count').forEach(function (el) { el.textContent = String(count); });
    $$('.filter-panel-note').forEach(function (el) { el.textContent = 'Активно: ' + count; });
  }

  /* ---------- уведомления и тосты ---------- */

  function initNotifications() {
    document.addEventListener('click', function (e) {
      var readAll = nearest(e.target, '.notif-readall');
      if (readAll) {
        $$('.notif-dot').forEach(function (dot) { dot.hidden = true; });
        readAll.textContent = 'Прочитано';
        readAll.disabled = true;
        var bellCount = $('.app-bell-count');
        if (bellCount) bellCount.hidden = true;
        return;
      }

      var closeToast = nearest(e.target, '.toast-close');
      var hideToast = nearest(e.target, '.toast .btn');
      if (closeToast || (hideToast && hideToast.textContent.indexOf('Скрыть') >= 0)) {
        var toast = nearest(closeToast || hideToast, '.toast');
        if (toast) toast.hidden = true;
      }
    });
  }

  /* ---------- журнал ---------- */

  function initJournal() {
    document.addEventListener('click', function (e) {
      var btn = nearest(e.target, '.journal-live .btn');
      if (!btn) return;
      var text = btn.textContent.trim();
      if (text.indexOf('Пауза') < 0 && text.indexOf('Продолжить') < 0) return;
      var live = nearest(btn, '.journal-live');
      var paused = live.classList.toggle('is-paused');
      btn.innerHTML = paused
        ? '<i class="i i-play" aria-hidden="true"></i>Продолжить'
        : '<i class="i i-pause" aria-hidden="true"></i>Пауза';
      btn.setAttribute('aria-pressed', String(paused));
      var status = $('.live-status', live);
      if (status) {
        var textNode = Array.prototype.slice.call(status.childNodes).filter(function (n) { return n.nodeType === 3; })[0];
        if (textNode) textNode.nodeValue = paused ? 'пауза' : 'live';
      }
    });
  }

  /* ---------- Markdown-редакторы, сохранение и комментарии ---------- */

  function linesWord(n) {
    var mod10 = n % 10;
    var mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'строка';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'строки';
    return 'строк';
  }

  function updateMdHint(editor, textarea) {
    var hint = $('.md-hint', editor);
    if (!hint) return;
    var count = textarea.value.split('\n').length;
    hint.textContent = 'Markdown · ' + count + ' ' + linesWord(count);
  }

  function insertMd(editor, textarea, kind) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var selected = textarea.value.slice(start, end);
    var before = '';
    var after = '';
    var placeholder = '';

    if (kind === 'Жирный') { before = '**'; after = '**'; placeholder = 'текст'; }
    else if (kind === 'Курсив') { before = '*'; after = '*'; placeholder = 'текст'; }
    else if (kind === 'Код') { before = '`'; after = '`'; placeholder = 'код'; }
    else if (kind === 'Список') { before = '- '; placeholder = 'пункт'; }
    else if (kind === 'Ссылка') { before = '['; after = '](url)'; placeholder = 'текст'; }
    else return;

    var inserted = before + (selected || placeholder) + after;
    textarea.setRangeText(inserted, start, end, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.focus();
    if (!selected) {
      textarea.setSelectionRange(start + before.length, start + before.length + placeholder.length);
    }
  }

  function initMarkdown() {
    $$('.md-editor').forEach(function (editor) {
      var ta = $('textarea', editor);
      if (!ta) return;
      ta.dataset.initialValue = ta.value;
      updateMdHint(editor, ta);
      ta.addEventListener('input', function () { updateMdHint(editor, ta); });
    });

    document.addEventListener('click', function (e) {
      var btn = nearest(e.target, '.md-btn');
      if (btn) {
        var editor = nearest(btn, '.md-editor');
        var ta = editor ? $('textarea', editor) : null;
        var label = btn.getAttribute('aria-label') || '';
        if (label === 'Предпросмотр') { showToast('Предпросмотр Markdown'); return; }
        if (ta) insertMd(editor, ta, label);
        return;
      }

      var reset = nearest(e.target, '.md-reset');
      if (reset) {
        var editorReset = nearest(reset, '.md-editor');
        var taReset = editorReset ? $('textarea', editorReset) : null;
        if (taReset && taReset.dataset.initialValue !== undefined) {
          taReset.value = taReset.dataset.initialValue;
          taReset.dispatchEvent(new Event('input', { bubbles: true }));
          showToast('Изменения сброшены');
        }
        return;
      }

      var save = nearest(e.target, '.md-save');
      if (save) {
        e.preventDefault();
        $$('.tab-dirty').forEach(function (dot) { dot.hidden = true; });
        showToast('Описание сохранено');
      }
    });
  }

  function initComments() {
    $$('.composer-area').forEach(function (area) {
      var composer = nearest(area, '.composer');
      if (!composer) return;
      var count = $('.composer-count', composer);
      var send = $('.composer-row button', composer);
      function sync() {
        if (count) count.textContent = area.value.length + '/2000';
        if (send) send.disabled = area.value.trim().length === 0;
      }
      area.addEventListener('input', sync);
      sync();
      if (send) {
        send.addEventListener('click', function () {
          var text = area.value.trim();
          if (!text) return;
          var list = $('.comment-list', composer.parentElement) || $('.comment-list');
          if (list) {
            var article = document.createElement('article');
            article.className = 'comment';
            var av = document.createElement('span');
            av.className = 'av av--accent';
            av.setAttribute('aria-hidden', 'true');
            av.textContent = 'DD';
            var body = document.createElement('div');
            body.className = 'comment-body';
            var head = document.createElement('div');
            head.className = 'comment-head';
            var author = document.createElement('span');
            author.className = 'comment-author';
            author.textContent = 'владелец';
            var time = document.createElement('span');
            time.className = 'comment-time';
            time.textContent = 'сейчас';
            head.appendChild(author);
            head.appendChild(time);
            var copy = document.createElement('p');
            copy.className = 'comment-text';
            copy.textContent = text;
            body.appendChild(head);
            body.appendChild(copy);
            article.appendChild(av);
            article.appendChild(body);
            list.appendChild(article);
          }
          area.value = '';
          area.dispatchEvent(new Event('input', { bubbles: true }));
          showToast('Комментарий отправлен');
        });
      }
    });
  }

  /* ---------- пароль, выбранные версии, копирование ---------- */

  function initMisc() {
    document.addEventListener('click', function (e) {
      var eye = nearest(e.target, '.password-eye');
      if (eye) {
        var field = nearest(eye, '.password-field');
        var input = field ? $('input', field) : null;
        if (input) {
          var show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          eye.setAttribute('aria-label', show ? 'Скрыть введённый токен' : 'Показать введённый токен');
        }
        return;
      }

      var histItem = nearest(e.target, '.hist-item');
      if (histItem) {
        $$('.hist-item').forEach(function (item) {
          item.classList.toggle('is-selected', item === histItem);
          if (item === histItem) item.setAttribute('aria-current', 'true');
          else item.removeAttribute('aria-current');
        });
        return;
      }

      var sbOpen = nearest(e.target, '.sb-open');
      if (sbOpen) { window.location.href = '02-board.html'; return; }

      var copy = nearest(e.target, '.mzw-code-actions .btn');
      if (copy && copy.textContent.indexOf('Скопировать') >= 0) {
        var code = $('.mzw-code');
        var text = code ? code.textContent : '';
        if (navigator.clipboard && text) navigator.clipboard.writeText(text).catch(function () {});
        showToast('Сниппет скопирован');
        return;
      }

      var makeCard = nearest(e.target, 'button');
      if (makeCard && makeCard.textContent.trim().indexOf('Создать карточку') >= 0) {
        window.location.href = /11-new-card\.html$/.test(window.location.pathname) ? '02-board.html' : '11-new-card.html';
        return;
      }

      var retry = nearest(e.target, '.calib-error .btn');
      if (retry) {
        root.setAttribute('data-state', 'default');
        showToast('Повторяю калибровку');
        return;
      }

      var removeThumb = nearest(e.target, '.thumb-remove');
      if (removeThumb) {
        var thumb = nearest(removeThumb, '.thumb');
        if (thumb) thumb.remove();
        showToast('Файл удалён');
        return;
      }

      var modalSave = nearest(e.target, '.modal-foot button.btn-primary');
      if (modalSave && modalSave.textContent.indexOf('Сохранить') >= 0) {
        showToast('Сохранено');
        return;
      }

      var restore = nearest(e.target, 'button');
      if (restore && restore.textContent.trim() === 'Восстановить') {
        showToast('Версия восстановлена');
        return;
      }

      var checkToken = nearest(e.target, '.access-check .btn');
      if (checkToken) {
        showToast('Токен проверен');
        return;
      }

      var profile = nearest(e.target, 'button');
      if (profile && profile.textContent.indexOf('Открыть файл профиля') >= 0) {
        showToast('Файл профиля открывается системным редактором');
        return;
      }

      var log = nearest(e.target, 'button');
      if (log && log.textContent.trim() === 'Показать лог') {
        showToast('Лог сервиса — в консоли плагина');
        return;
      }

      var retryAny = nearest(e.target, 'button');
      if (retryAny && retryAny.textContent.trim() === 'Повторить') {
        showToast('Повторяю запрос');
      }
    });
  }

  function init() {
    initStateLinks();
    initBoardArrows();
    initPressed();
    initSearchAndFilters();
    initNotifications();
    initJournal();
    initMarkdown();
    initComments();
    initMisc();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* Общие поведения всех макетов: очистка поиска, кнопка «наверх», сетевой статус, загрузка. */
(function () {
  var isPrint = /print-web\.html$/.test(location.pathname);
  if (document.querySelector('.phone')) document.body.classList.add('has-phone');

  /* ---------- очистка поиска ---------- */
  function ensureClear(input) {
    var wrap = input.closest('.search-wrap');
    if (!wrap) return null;
    var btn = wrap.querySelector('.search-clear');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-clear';
      btn.setAttribute('aria-label', 'Очистить поиск');
      btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
      wrap.appendChild(btn);
    }
    btn.hidden = !input.value;
    return btn;
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input.search, input.inp, .search-wrap input')) ensureClear(t);
  }, true);
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input.search, input.inp, .search-wrap input')) { var b = ensureClear(t); if (b) b.hidden = !t.value; }
  });
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.search-clear');
    if (!btn) return;
    var wrap = btn.closest('.search-wrap');
    var input = wrap && wrap.querySelector('input');
    if (!input) return;
    input.value = '';
    btn.hidden = true;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });

  /* ---------- кнопка «наверх» ---------- */
  var top = null;
  function ensureTop() {
    if (top) return top;
    top = document.createElement('button');
    top.type = 'button';
    top.className = 'scroll-top';
    top.setAttribute('aria-label', 'Вернуться наверх страницы');
    top.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(top);
    return top;
  }
  window.addEventListener('scroll', function () {
    var y = window.scrollY || document.documentElement.scrollTop;
    ensureTop().classList.toggle('is-on', y > 420);
  }, { passive: true });

  /* ---------- сетевой статус ---------- */
  var STATUS_TITLE = {
    online: 'Синхронизация: всё отправлено',
    pending: 'Синхронизация: правки ждут отправки',
    syncing: 'Синхронизация: идёт отправка',
    offline: 'Синхронизация: нет связи',
    error: 'Синхронизация: есть проблемы',
    auth: 'Синхронизация: нужен вход'
  };
  function syncStatus(s) {
    if (!s || s === 'idle') document.documentElement.removeAttribute('data-sync-status');
    else document.documentElement.setAttribute('data-sync-status', s);
    var mark = document.querySelector('.side-mark');
    if (mark) mark.title = STATUS_TITLE[s || 'online'] || '';
  }
  window.pvSyncStatus = syncStatus;

  var NET = { el: null, timer: null };
  var TEXT = {
    offline: 'Нет связи · изменения сохранятся',
    sync: 'Синхронизируем…',
    error: 'Не удалось отправить · повторить',
    online: 'Снова на связи'
  };
  function netEl() {
    if (NET.el) return NET.el;
    var el = document.createElement('div');
    el.className = 'net';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="net-dot"></span><span class="net-text"></span><button type="button" class="net-retry" hidden>Повторить</button>';
    el.querySelector('.net-retry').addEventListener('click', function () {
      netSet('sync');
      setTimeout(function () { netSet(navigator.onLine === false ? 'offline' : 'online'); }, 900);
    });
    document.body.appendChild(el);
    NET.el = el;
    return el;
  }
  function netSet(state) {
    if (isPrint) return;
    var el = netEl();
    var text = el.querySelector('.net-text');
    var retry = el.querySelector('.net-retry');
    clearTimeout(NET.timer);
    if (!state || state === 'idle') { el.removeAttribute('data-state'); el.classList.remove('is-on'); syncStatus('online'); return; }
    syncStatus(state);
    el.setAttribute('data-state', state);
    text.textContent = TEXT[state] || '';
    retry.hidden = state !== 'error';
    el.classList.add('is-on');
    if (state === 'online') NET.timer = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }
  window.pvNet = netSet;
  window.addEventListener('offline', function () { netSet('offline'); });
  window.addEventListener('online', function () { netSet('online'); });
  var forced = (location.search.match(/[?&]net=([a-z]+)/) || [])[1];
  if (forced) netSet(forced);
  else if (navigator.onLine === false) netSet('offline');
  else if (!document.documentElement.hasAttribute('data-sync-status')) syncStatus('online');

  /* ---------- вуаль поверх фона ---------- */
  if (!isPrint) {
    var veil = document.createElement('div');
    veil.className = 'app-veil';
    veil.setAttribute('aria-hidden', 'true');
    document.documentElement.appendChild(veil);
  }

  /* ---------- загрузочный экран ---------- */
  function buildLoader() {
    var el = document.createElement('div');
    el.className = 'page-loader';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<img class="page-loader__mark" src="assets/preloader.svg" width="96" height="96" alt="" aria-hidden="true" draggable="false"><p class="page-loader__text">Загружаем…</p><div class="page-loader__bar"><span></span></div>';
    return el;
  }
  if (!isPrint) {
    var loader = buildLoader();
    document.documentElement.appendChild(loader);
    requestAnimationFrame(function () { loader.classList.add('is-on'); });
    var started = Date.now(), minShown = 620;
    function hideLoader() {
      var wait = Math.max(0, minShown - (Date.now() - started));
      setTimeout(function () {
        loader.classList.remove('is-on');
        loader.classList.add('is-done');
        setTimeout(function () { if (loader.parentNode) loader.remove(); }, 320);
      }, wait);
    }
    var forcedLoader = /[?&]loading=1/.test(location.search);
    if (!forcedLoader) {
      if (document.readyState === 'complete') hideLoader();
      else window.addEventListener('load', hideLoader, { once: true });
    }
  }
  /* ---------- сессия пользователя ---------- */
  (function () {
    var user = null;
    try { user = JSON.parse(localStorage.getItem('pv-user') || 'null'); } catch (e) { user = null; }
    if (!user) return;
    var name = (user.firstName || '') + ' ' + (user.lastName || '');
    name = name.trim() || user.email;
    var foot = document.querySelector('.side-foot');
    if (!foot) {
      var side = document.querySelector('.side');
      if (side) {
        foot = document.createElement('div');
        foot.className = 'side-foot';
        side.appendChild(foot);
      }
    }
    if (foot) {
      foot.innerHTML = '<span>' + name + '</span> · <a href="#" class="role-out" style="color:var(--text-3)">выйти</a>';
      foot.querySelector('.role-out').addEventListener('click', function (e) {
        e.preventDefault();
        try { localStorage.removeItem('pv-user'); } catch (err) {}
        location.href = 'login-web.html';
      });
    }
    if (user.role !== 'admin') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-admin]'), function (el) { el.hidden = true; });
    }

  })();

  window.pvLoading = function (on) {
    if (isPrint) return;
    if (on && !document.querySelector('.page-loader')) {
      var el = buildLoader();
      document.documentElement.appendChild(el);
      requestAnimationFrame(function () { el.classList.add('is-on'); });
    } else if (!on) {
      var cur = document.querySelector('.page-loader');
      if (cur) { cur.classList.remove('is-on'); setTimeout(function () { if (cur.parentNode) cur.remove(); }, 300); }
    }
  };
})();

/* k1699 п.2: переключатель состояний макетов (?state=loading|empty|error|offline).
   Разметку состояний не дублируем в каждом макете: панель показывает 4 состояния
   поверх экрана, а сам макет в ready не меняется (паритет с приложением цел). */
(function () {
  var STATES = [['ready', 'Готово'], ['loading', 'Загрузка'], ['empty', 'Пусто'], ['error', 'Ошибка'], ['offline', 'Офлайн']];
  var params = new URLSearchParams(location.search);
  var state = params.get('state') || 'ready';
  if (!STATES.some(function (s) { return s[0] === state; })) state = 'ready';
  document.documentElement.setAttribute('data-state', state);
  var style = document.createElement('style');
  style.textContent = [
    '.state-switch{position:fixed;right:8px;bottom:8px;z-index:99999;display:flex;gap:4px;padding:4px;border-radius:10px;background:rgba(8,16,22,.82);border:1px solid rgba(255,255,255,.14);font:11px/1 system-ui,sans-serif}',
    '.state-switch button{border:0;border-radius:7px;padding:5px 7px;background:transparent;color:#a9bec9;cursor:pointer}',
    '.state-switch button[aria-pressed="true"]{background:#edf4f7;color:#10202b;font-weight:700}',
    '.state-demo{position:fixed;inset:0;z-index:99998;display:none;place-items:center;padding:20px;background:rgba(8,16,22,.55);font:14px/1.4 system-ui,sans-serif;color:#edf4f7}',
    'html[data-state="loading"] .state-demo,html[data-state="empty"] .state-demo,html[data-state="error"] .state-demo,html[data-state="offline"] .state-demo{display:grid}',
    '.state-demo__card{max-width:320px;width:100%;padding:18px;border-radius:16px;background:#10202b;border:1px solid rgba(148,199,214,.28)}',
    '.state-demo__card b{display:block;margin-bottom:6px;font-size:15px}',
    '.state-demo__card p{margin:0 0 12px;color:#a9bec9}',
    '.state-demo__card .btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border-radius:12px;border:0;background:#edf4f7;color:#10202b;font-weight:700;cursor:pointer}',
    '.state-demo__skel{height:12px;border-radius:6px;background:rgba(255,255,255,.16);margin:8px 0}',
    '.state-demo__skel:nth-child(3){width:80%}.state-demo__skel:nth-child(4){width:60%}',
    '.state-demo__off{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;background:rgba(255,181,71,.14);color:#ffd79a;margin-bottom:10px}',
  ].join('');
  document.head.appendChild(style);
  var cards = {
    loading: '<div class="state-demo__card"><b>Загрузка</b><div class="state-demo__skel"></div><div class="state-demo__skel"></div><div class="state-demo__skel"></div></div>',
    empty: '<div class="state-demo__card"><b>Пока пусто</b><p>Добавьте первую запись</p><button class="btn" type="button">Добавить</button></div>',
    error: '<div class="state-demo__card"><b>Не удалось загрузить</b><p>Проверьте связь и повторите</p><button class="btn" type="button">Повторить</button></div>',
    offline: '<div class="state-demo__card"><div class="state-demo__off">● Нет связи · изменения сохранены локально</div><p>Экран продолжает работать</p><button class="btn" type="button">Продолжить</button></div>',
  };
  var demo = document.createElement('div');
  demo.className = 'state-demo';
  demo.setAttribute('data-testid', 'state-demo');
  demo.innerHTML = cards[state] || '';
  document.body.appendChild(demo);
  var bar = document.createElement('div');
  bar.className = 'state-switch';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Состояние макета');
  STATES.forEach(function (pair) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = pair[1];
    btn.setAttribute('aria-pressed', String(pair[0] === state));
    btn.addEventListener('click', function () {
      var url = new URL(location.href);
      if (pair[0] === 'ready') url.searchParams.delete('state'); else url.searchParams.set('state', pair[0]);
      location.href = url.toString();
    });
    bar.appendChild(btn);
  });
  document.body.appendChild(bar);
})();

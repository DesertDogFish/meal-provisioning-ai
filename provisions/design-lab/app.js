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

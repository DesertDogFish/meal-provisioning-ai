/* ПРОВИАНТ · design-lab · lab.js — вся интерактивность витрины. Без сборки. */
(function () {
  const SKINS = [
    { id: 'prov',       name: 'Провиант',   tag: 'текущий',     display: 'Unbounded',        body: 'Manrope' },
    { id: 'terracotta', name: 'Терракота',  tag: 'earth + lime', display: 'Fraunces',        body: 'Inter' },
    { id: 'sage',       name: 'Шалфей',     tag: 'wellness',     display: 'Bricolage',       body: 'Inter' },
    { id: 'biolum',     name: 'Биолюм',     tag: 'ocean glow',   display: 'Space Grotesk',   body: 'Inter' },
    { id: 'cocoa',      name: 'Какао',      tag: 'creamy mono',  display: 'Instrument Serif', body: 'Manrope' },
  ];

  function qs(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  function applySkin(id) {
    document.documentElement.setAttribute('data-skin', id);
    set('pv-lab-skin', id);
    document.querySelectorAll('[data-skin-pick]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-skin-pick') === id));
    });
    const meta = SKINS.find(function (s) { return s.id === id; });
    const label = document.getElementById('skin-label');
    if (label && meta) label.textContent = meta.name;
    document.dispatchEvent(new CustomEvent('pv:skin', { detail: meta }));
  }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    set('pv-lab-theme', t);
    document.querySelectorAll('[data-theme-pick]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-pick') === t));
    });
  }

  function init() {
    applySkin(qs('pv-lab-skin', 'prov'));
    applyTheme(qs('pv-lab-theme', 'dark'));

    document.addEventListener('click', function (e) {
      const el = e.target.closest('[data-skin-pick],[data-theme-pick],[data-toggle],[data-open],[data-toast],[data-tab]');
      if (!el) return;

      if (el.hasAttribute('data-skin-pick')) { applySkin(el.getAttribute('data-skin-pick')); return; }
      if (el.hasAttribute('data-theme-pick')) { applyTheme(el.getAttribute('data-theme-pick')); return; }

      if (el.hasAttribute('data-toggle')) {
        const target = document.querySelector(el.getAttribute('data-toggle'));
        if (!target) return;
        const open = !target.classList.contains('is-open');
        target.classList.toggle('is-open', open);
        const focusable = target.querySelector('input,button,select');
        if (open && focusable) setTimeout(function () { focusable.focus(); }, 60);
      }
      if (el.hasAttribute('data-open')) {
        const target = document.querySelector(el.getAttribute('data-open'));
        if (target) target.classList.add('is-open');
      }
      if (el.hasAttribute('data-close')) {
        el.closest('.overlay,.sheet')?.classList.remove('is-open');
      }
      if (el.hasAttribute('data-toast')) {
        const kind = el.getAttribute('data-toast');
        const text = el.getAttribute('data-toast-text') || kind;
        pushToast(kind, text);
      }
      if (el.hasAttribute('data-tab')) {
        const group = el.closest('[data-tabgroup]');
        const key = el.getAttribute('data-tab');
        group.querySelectorAll('[data-tab]').forEach(function (b) {
          b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === key));
        });
        group.querySelectorAll('[data-panel]').forEach(function (p) {
          p.hidden = p.getAttribute('data-panel') !== key;
        });
      }
    });

    // закрытие оверлея кликом по фону и Esc
    document.addEventListener('click', function (e) {
      if (e.target.classList && e.target.classList.contains('overlay')) e.target.classList.remove('is-open');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      const open = document.querySelector('.overlay.is-open,.sheet.is-open');
      if (open) open.classList.remove('is-open');
    });

    // ввод суммы в чеке: пересчёт итога и «не введено N»
    document.querySelectorAll('[data-checks]').forEach(initChecks);

    // кнопка «скопировать палитру»
    document.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        const tokens = readTokens();
        navigator.clipboard?.writeText(tokens).catch(function () {});
        b.textContent = 'скопировано';
        setTimeout(function () { b.textContent = 'скопировать токены'; }, 1600);
      });
    });
  }

  function initChecks(root) {
    const actual = function () {
      return Array.from(root.querySelectorAll('[data-price]')).map(function (i) { return i.value; });
    };
    function update() {
      const rows = root.querySelectorAll('[data-price]');
      let sum = 0, filled = 0;
      rows.forEach(function (i) {
        const v = parseFloat(i.value);
        const filledNow = !isNaN(v) && v > 0;
        if (filledNow) { sum += v; filled++; }
        i.closest('tr')?.classList.toggle('row-attention', !filledNow);
      });
      const total = root.querySelector('[data-total]');
      const left = root.querySelector('[data-left]');
      if (total) total.textContent = filled ? 'Итого: ' + sum.toLocaleString('ru-RU') + ' ₽' : 'Итого: нет данных';
      if (left) left.textContent = filled === rows.length ? 'Введено всё' : 'Не введено: ' + (rows.length - filled) + ' из ' + rows.length;
    }
    root.querySelectorAll('[data-price]').forEach(function (i) { i.addEventListener('input', update); });
    update();
  }

  function readTokens() {
    const cs = getComputedStyle(document.documentElement);
    const names = ['bg-0','bg-1','bg-2','bg-3','text-1','text-2','text-3','accent','accent-strong','accent2','accent2-strong','danger','success','line','line-strong'];
    const lines = names.map(function (n) { return '--' + n + ': ' + cs.getPropertyValue('--' + n).trim() + ';'; });
    return '/* skin: ' + document.documentElement.getAttribute('data-skin') + ' · theme: ' + document.documentElement.getAttribute('data-theme') + ' */\n:root{' + lines.join(' ') + '}';
  }

  function pushToast(kind, text) {
    const host = document.getElementById('toast-host');
    if (!host) return;
    const t = document.createElement('div');
    t.className = 'toast toast-' + kind;
    t.setAttribute('role', 'status');
    t.textContent = text;
    host.appendChild(t);
    setTimeout(function () { t.remove(); }, 3800);
  }

  window.PVL = { skins: SKINS, applySkin: applySkin, applyTheme: applyTheme, pushToast: pushToast };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

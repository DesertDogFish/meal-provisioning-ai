/* Редактор блюда — интерактив макета (веб и мобильный).
   Один скрипт на оба экрана: классы одинаковые, различаются только размеры в CSS.
   Что живёт: поиск и добавление продукта, количество, удаление строки, категория,
   тип приёма, порции/минуты, счётчики состава и шагов, сводка ккал.
   Чего НЕ делаем: сохранения, сети, валидации бэкенда — этого в макете нет. */
(function () {
  'use strict';

  const root = document.getElementById('ov-editor') || document.querySelector('.phone');
  if (!root) return;

  /* Каталог для поиска: имя, единица, ккал/100 г (для штучных — null). */
  const CATALOG = [
    { n: 'Сайра в масле (консервы)', u: 'шт', k: null },
    { n: 'Скумбрия в масле', u: 'шт', k: null },
    { n: 'Сардина в масле', u: 'шт', k: null },
    { n: 'Тушёнка говяжья', u: 'шт', k: null },
    { n: 'Картофель', u: 'г', k: 77 },
    { n: 'Лук репчатый', u: 'шт', k: 41 },
    { n: 'Морковь', u: 'шт', k: 41 },
    { n: 'Пшено', u: 'г', k: 348 },
    { n: 'Крупа гречневая', u: 'г', k: 343 },
    { n: 'Рис', u: 'г', k: 344 },
    { n: 'Макароны', u: 'г', k: 350 },
    { n: 'Овсяные хлопья', u: 'г', k: 352 },
    { n: 'Молоко сухое', u: 'г', k: 480 },
    { n: 'Сливки сухие', u: 'г', k: 520 },
    { n: 'Масло сливочное', u: 'г', k: 748 },
    { n: 'Сахар', u: 'г', k: 400 },
    { n: 'Соль', u: 'г', k: 0 },
    { n: 'Сухофрукты', u: 'г', k: 280 },
    { n: 'Орехи', u: 'г', k: 600 },
    { n: 'Сыр', u: 'г', k: 380 },
    { n: 'Чай', u: 'шт', k: null }
  ];
  const CATEGORIES = ['Супы', 'Каши', 'Второе', 'Выпечка', 'Перекусы', 'Без категории'];

  const rowsEl = root.querySelector('.re-rows');
  const addInput = root.querySelector('.re-new .re-pick input');
  const sugEl = root.querySelector('.re-new .re-sug');
  const kcalEl = root.querySelector('.re-kcal');
  const stepsEl = root.querySelector('.re-steps textarea');
  const ddBtn = root.querySelector('.re-body .dd-btn') || root.querySelector('.dd-btn');
  const ddMenu = root.querySelector('.re-body .dd-menu') || root.querySelector('.dd-menu');
  const countEls = root.querySelectorAll('.re-count');
  const sumEl = root.querySelector('.re-sum');

  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  const plural = (n, forms) => {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  };

  /* ── состояние строк: читаем из разметки, дальше живём своим ────────── */
  let rows = [];
  if (rowsEl) {
    rowsEl.querySelectorAll('.re-row').forEach((row) => {
      const name = row.querySelector('.re-pick input');
      const qty = row.querySelector('.qty');
      const unit = row.querySelector('.re-amt span');
      if (!name) return;
      rows.push({
        name: name.value,
        amount: qty ? qty.value : '',
        unit: unit ? unit.textContent.trim() : 'г'
      });
    });
  }

  function setState(state) {
    document.documentElement.setAttribute('data-state', state);
  }

  function rowHtml(r, i) {
    return '<div class="re-row" data-i="' + i + '">'
      + '<div class="re-pick"><svg class="mag" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'
      + '<input value="' + esc(r.name) + '" aria-label="Продукт" role="combobox" aria-expanded="false" aria-autocomplete="list"></div>'
      + '<label class="re-amt"><input class="qty" value="' + esc(r.amount) + '" aria-label="Количество"><span>' + esc(r.unit) + '</span></label>'
      + '<button class="re-del" type="button" aria-label="Удалить строку" data-del="' + i + '">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>'
      + '</button></div>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  /* ── пересчёт счётчиков и сводки ────────────────────────────────────── */
  function refresh() {
    const n = rows.length;
    if (countEls[0]) countEls[0].textContent = String(n);

    const servings = Number((root.querySelector('.re-stepper input[id*="serv"]') || {}).value) || 4;
    let grams = 0;
    let kcal = 0;
    let unknown = false;
    rows.forEach((r) => {
      const amount = Number(String(r.amount).replace(',', '.')) || 0;
      const p = CATALOG.find((x) => norm(x.n) === norm(r.name));
      if (r.unit === 'г' || r.unit === 'кг') {
        const g = r.unit === 'кг' ? amount * 1000 : amount;
        grams += g;
        if (p && p.k != null) kcal += (g / 100) * p.k;
        else unknown = true;
      } else {
        unknown = true;
      }
    });

    if (kcalEl) {
      const perServ = grams / Math.max(1, servings);
      kcalEl.textContent = unknown
        ? '≈ ' + Math.round(perServ) + ' г/порция — расчёт из продуктов'
        : '≈ ' + Math.round(kcal / Math.max(1, servings)) + ' ккал/порция · ' + Math.round(perServ) + ' г/порция — расчёт из продуктов';
    }

    if (sumEl) {
      const mins = (root.querySelector('.re-stepper input[id*="time"]') || {}).value || 0;
      sumEl.innerHTML = '<span><b>' + n + '</b> ' + plural(n, ['позиция', 'позиции', 'позиций']) + '</span>'
        + '<span><b>' + mins + '</b> мин</span>'
        + '<span><b>' + servings + '</b> ' + plural(servings, ['порция', 'порции', 'порций']) + '</span>';
    }

    if (stepsEl && countEls[1]) {
      const steps = stepsEl.value.split('\n').map((s) => s.trim()).filter(Boolean).length;
      countEls[1].textContent = steps + ' ' + plural(steps, ['шаг', 'шага', 'шагов']);
    }
  }

  function renderRows() {
    if (!rowsEl) return;
    rowsEl.innerHTML = rows.map(rowHtml).join('');
    refresh();
  }

  /* ── поиск и добавление продукта ────────────────────────────────────── */
  function renderSuggestions(query) {
    if (!sugEl) return;
    const q = norm(query);
    const hits = (q ? CATALOG.filter((p) => norm(p.n).includes(q)) : CATALOG.slice(0, 4)).slice(0, 5);

    let html = '<div class="re-sug-head">' + (q ? 'Совпадения' : 'Частые продукты') + '</div>';
    hits.forEach((p) => {
      html += '<button class="re-sug-item" type="button" data-add="' + esc(p.n) + '" data-unit="' + p.u + '">'
        + '<span>' + esc(p.n) + '</span>'
        + '<small>' + (p.k == null ? p.u : p.k + ' ккал/100 г') + '</small></button>';
    });
    if (q && !hits.some((p) => norm(p.n) === q) && q.length >= 2) {
      html += '<button class="re-sug-item re-sug-new" type="button" data-add="' + esc(query.trim()) + '" data-unit="г">'
        + '<span>Создать «' + esc(query.trim()) + '»</span><small>новый продукт</small></button>';
    }
    if (!hits.length && q.length < 2) html += '<div class="re-sug-foot">Начните печатать название</div>';
    else html += '<div class="re-sug-foot">Печатайте дальше — список сузится</div>';

    sugEl.innerHTML = html;
  }

  function openPicker() {
    setState('add');
    renderSuggestions(addInput ? addInput.value : '');
  }
  function closePicker() {
    setState('default');
  }

  if (addInput) {
    addInput.addEventListener('focus', openPicker);
    addInput.addEventListener('input', () => { setState('add'); renderSuggestions(addInput.value); });
    addInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePicker(); addInput.blur(); } });
  }

  if (sugEl) {
    sugEl.addEventListener('mousedown', (e) => {
      const item = e.target.closest('[data-add]');
      if (!item) return;
      e.preventDefault();
      rows.push({ name: item.getAttribute('data-add'), amount: '', unit: item.getAttribute('data-unit') || 'г' });
      renderRows();
      if (addInput) { addInput.value = ''; addInput.focus(); }
      openPicker();
    });
  }

  /* ── строки: удаление и правка количества ───────────────────────────── */
  if (rowsEl) {
    rowsEl.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (!del) return;
      rows.splice(Number(del.getAttribute('data-del')), 1);
      renderRows();
    });
    rowsEl.addEventListener('input', (e) => {
      const qty = e.target.closest('.qty');
      if (!qty) return;
      const row = qty.closest('.re-row');
      const i = Number(row.getAttribute('data-i'));
      if (rows[i]) rows[i].amount = qty.value;
      refresh();
    });
  }

  /* ── категория ──────────────────────────────────────────────────────── */
  if (ddBtn && ddMenu) {
    ddMenu.innerHTML = CATEGORIES.map((c, i) =>
      '<button class="dd-item" type="button" data-cat="' + esc(c) + '"' + (i === 0 ? ' aria-selected="true"' : '') + '>' + esc(c) + '</button>'
    ).join('');
    ddBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const open = document.documentElement.getAttribute('data-state') === 'cat';
      setState(open ? 'default' : 'cat');
      ddBtn.setAttribute('aria-expanded', String(!open));
    });
    ddMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-cat]');
      if (!item) return;
      ddMenu.querySelectorAll('.dd-item').forEach((b) => b.removeAttribute('aria-selected'));
      item.setAttribute('aria-selected', 'true');
      const label = ddBtn.querySelector('span');
      if (label) label.textContent = item.getAttribute('data-cat');
      setState('default');
      ddBtn.setAttribute('aria-expanded', 'false');
    });
  }

  /* ── тип приёма, степперы, шаги ─────────────────────────────────────── */
  root.querySelectorAll('.seg').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    });
  });

  root.querySelectorAll('.re-stepper').forEach((st) => {
    const input = st.querySelector('input');
    if (!input) return;
    st.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        const min = Number(input.getAttribute('min') || 0);
        const step = b.textContent.trim() === '+' ? 1 : -1;
        const next = Math.max(min, (Number(input.value) || 0) + step);
        input.value = String(next);
        refresh();
      });
    });
    input.addEventListener('input', refresh);
  });

  if (stepsEl) stepsEl.addEventListener('input', refresh);

  /* ── превью картинки: наведение/тап увеличивает ─────────────────────── */
  const tile = root.querySelector('.re-img .tile');
  if (tile) {
    const zoom = document.createElement('div');
    zoom.className = 're-img-zoom';
    zoom.setAttribute('aria-hidden', 'true');
    const bg = getComputedStyle(tile).backgroundImage;
    zoom.style.backgroundImage = bg === 'none' ? '' : bg;
    document.body.appendChild(zoom);

    /* увеличенное превью — по центру экрана: так его видно целиком,
       где бы ни была картинка в форме */
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const narrow = vw < 600;
      const w = Math.min(narrow ? vw - 32 : 520, 520);
      const h = Math.min(narrow ? Math.round(vh * 0.4) : 340, 340);
      zoom.style.width = w + 'px';
      zoom.style.height = h + 'px';
      zoom.style.left = Math.round((vw - w) / 2) + 'px';
      zoom.style.top = Math.round((vh - h) / 2) + 'px';
    };
    const show = () => { place(); zoom.classList.add('is-on'); };
    const hide = () => zoom.classList.remove('is-on');

    /* На телефоне браузер после тапа сам шлёт mouseenter — если слушать его
       вслепую, увеличение открывается и тут же закрывается кликом. Поэтому
       наведение слушаем только для мыши, а тап — отдельно. */
    let lastPointer = 'mouse';
    tile.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType || 'mouse'; });

    tile.addEventListener('mouseenter', () => { if (lastPointer === 'mouse') show(); });
    tile.addEventListener('mouseleave', () => { if (lastPointer === 'mouse') hide(); });
    tile.addEventListener('focus', () => { if (lastPointer === 'mouse') show(); });
    tile.addEventListener('blur', hide);

    tile.addEventListener('click', (e) => {
      if (lastPointer === 'mouse') return;
      e.stopPropagation();
      if (zoom.classList.contains('is-on')) hide(); else show();
    });

    /* на телефоне увеличение закрывается тапом в любом другом месте */
    document.addEventListener('click', (e) => {
      if (zoom.classList.contains('is-on') && !tile.contains(e.target)) hide();
    });

    tile.setAttribute('tabindex', '0');
    tile.setAttribute('role', 'img');
    window.addEventListener('scroll', () => { if (zoom.classList.contains('is-on')) place(); }, { passive: true });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.documentElement.getAttribute('data-state') !== 'default') {
      setState('default');
      if (ddBtn) ddBtn.setAttribute('aria-expanded', 'false');
    }
  });

  renderRows();
  if (addInput) addInput.value = '';
})();

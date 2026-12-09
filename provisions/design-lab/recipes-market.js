/* Каталог блюд как витрина — макет (tasks/recipe-categories-marketplace.md).
   Три концепции: плитки, рейка, корзина. Один рендерер на desktop и mobile. */
(function () {
  'use strict';

  const root = document.getElementById('rmRoot');
  if (!root) return;
  const mobile = root.getAttribute('data-view') === 'mobile';
  document.body.setAttribute('data-rm-view', mobile ? 'mobile' : 'desktop');
  document.documentElement.classList.add('rm-glass-app');

  const ART = {
    bowl: '<path d="M12 26h56c0 15-12 25-28 25S12 41 12 26Z" fill="currentColor" opacity=".28"/><path d="M18 27c5-10 13-14 22-14s17 4 22 14" fill="none" stroke="currentColor" stroke-width="3" opacity=".55"/><path d="M10 54h60" stroke="currentColor" stroke-width="3" opacity=".35"/>',
    soup: '<path d="M18 24h44v22a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8V24Z" fill="currentColor" opacity=".28"/><path d="M14 24h52" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M30 18c0-4 4-5 4-9M40 18c0-4 4-5 4-9M50 18c0-4 4-5 4-9" stroke="currentColor" stroke-width="2" fill="none" opacity=".5"/>',
    main: '<circle cx="40" cy="34" r="22" fill="currentColor" opacity=".25"/><circle cx="40" cy="34" r="14" fill="none" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M20 12v8M60 12v8" stroke="currentColor" stroke-width="3" opacity=".45"/>',
    baking: '<path d="M18 22h44a8 8 0 0 1 8 8v18a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V30a8 8 0 0 1 8-8Z" fill="currentColor" opacity=".26"/><path d="m24 30 8 6 8-6 8 6 8-6" fill="none" stroke="currentColor" stroke-width="3" opacity=".5"/>',
    snacks: '<circle cx="26" cy="38" r="12" fill="currentColor" opacity=".27"/><circle cx="48" cy="34" r="11" fill="currentColor" opacity=".35"/><circle cx="60" cy="46" r="8" fill="currentColor" opacity=".25"/>',
    drinks: '<path d="M22 18h36l-5 34a6 6 0 0 1-6 5H33a6 6 0 0 1-6-5L22 18Z" fill="currentColor" opacity=".26"/><path d="M20 18h40" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M32 12c0-3 4-4 4-7M46 12c0-3 4-4 4-7" stroke="currentColor" stroke-width="2" fill="none" opacity=".45"/>',
    sandwich: '<path d="m14 38 18-20a8 8 0 0 1 12 0l18 20a6 6 0 0 1-8 9H22a6 6 0 0 1-8-9Z" fill="currentColor" opacity=".25"/><path d="M22 43h36" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="m26 33 6-7 6 7 6-7 6 7" stroke="currentColor" stroke-width="2" fill="none" opacity=".45"/>'
  };

  const TRASH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';

  const CATEGORIES = [
    { id: 'kashi', name: 'Каши', icon: 'bowl' },
    { id: 'soups', name: 'Супы', icon: 'soup' },
    { id: 'main', name: 'Второе', icon: 'main' },
    { id: 'baking', name: 'Выпечка', icon: 'baking' },
    { id: 'snacks', name: 'Перекусы', icon: 'snacks' },
    { id: 'drinks', name: 'Напитки', icon: 'drinks' },
    { id: 'sandwiches', name: 'Бутерброды', icon: 'sandwich' }
  ];

  const DISHES = [
    { id: 'oat', name: 'Овсянка с сухофруктами', cat: 'kashi', time: 10, products: 4 },
    { id: 'semolina', name: 'Манная каша с джемом', cat: 'kashi', time: 12, products: 3 },
    { id: 'buckwheat', name: 'Гречневая каша молочная', cat: 'kashi', time: 20, products: 3 },
    { id: 'borsch', name: 'Суп борщ походный', cat: 'soups', time: 40, products: 4 },
    { id: 'pea', name: 'Суп гороховый с копчёностями', cat: 'soups', time: 45, products: 2 },
    { id: 'meat', name: 'Гречка с тушёнкой', cat: 'main', time: 25, products: 3 },
    { id: 'rice', name: 'Рис с курицей', cat: 'main', time: 30, products: 3 },
    { id: 'pasta', name: 'Макароны с тушёнкой', cat: 'main', time: 20, products: 2 },
    { id: 'croutons', name: 'Гренки с яйцом и сыром', cat: 'baking', time: 10, products: 3 },
    { id: 'nuts', name: 'Орехи и сухофрукты', cat: 'snacks', time: 0, products: 2 },
    { id: 'compote', name: 'Компот из сухофруктов', cat: 'drinks', time: 8, products: 3 },
    { id: 'sandwich', name: 'Бутерброд с сыром', cat: 'sandwiches', time: 5, products: 2 }
  ];

  const TRIPS = [{ name: 'Алтай', meta: '12–16 дек · 4 человека' }, { name: 'Карелия, август', meta: '12–15 авг · 6 человек' }];
  const DAYS = [{ name: '1 день', meta: '12 дек, пт' }, { name: '2 день', meta: '13 дек, сб' }, { name: '3 день', meta: '14 дек, вс' }];
  const MEALS = [{ name: 'Завтрак' }, { name: 'Обед' }, { name: 'Ужин' }];

  let concept = 'tiles';
  let category = null;
  let selected = new Set();
  let sheet = null;
  let previewId = null;
  let step = 0;
  let picked = { trip: 0, day: 1, meal: 1 };

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  function art(kind, cls) {
    return '<svg class="' + cls + '" viewBox="0 0 80 60" fill="none" aria-hidden="true">' + ART[kind] + '</svg>';
  }
  function iconOf(catId) {
    const c = CATEGORIES.filter(function (x) { return x.id === catId; })[0];
    return c ? c.icon : 'bowl';
  }
  function prodWord(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'продукт';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'продукта';
    return 'продуктов';
  }
  function catName(catId) {
    const c = CATEGORIES.filter(function (x) { return x.id === catId; })[0];
    return c ? c.name : 'Все блюда';
  }
  function dishesOf(catId) {
    return catId && catId !== 'all' ? DISHES.filter(function (d) { return d.cat === catId; }) : DISHES;
  }
  function writeFlag(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
  function readFlag(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

  function toast(message) {
    let host = document.getElementById('rmToasts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rmToasts';
      host.className = 'rm-toasts';
      host.setAttribute('role', 'status');
      document.body.appendChild(host);
    }
    const item = document.createElement('div');
    item.className = 'rm-toast';
    item.textContent = message;
    host.appendChild(item);
    setTimeout(function () { item.remove(); }, 2600);
  }

  function tileHtml(cat) {
    const count = dishesOf(cat.id).length;
    return '<button class="rm-cat" data-cat="' + cat.id + '">' +
      '<span class="rm-cat-art">' + art(cat.icon, '') + '</span>' +
      '<span class="rm-cat-name">' + esc(cat.name) + '</span>' +
      '<span class="rm-cat-meta">' + count + ' ' + (count === 1 ? 'блюдо' : 'блюд') + '</span>' +
    '</button>';
  }

  function dishHtml(dish) {
    const on = selected.has(dish.id);
    const actions =
      '<span class="rm-dish-acts">' +
        '<button class="rm-dish-act" data-preview="' + dish.id + '">Подробнее</button>' +
        '<button class="rm-dish-act' + (on ? ' is-picked' : '') + '" data-select="' + dish.id +
          '" aria-pressed="' + String(on) + '">' + (on ? 'Выбрано' : 'В поход') + '</button>' +
        '<button class="rm-dish-icon is-danger" data-remove="' + dish.id + '" aria-label="Удалить блюдо">' + TRASH_ICON + '</button>' +
      '</span>';
    return '<article class="rm-dish' + (on ? ' is-selected' : '') + '" data-cat="' + dish.cat + '">' +
      '<span class="rm-dish-art">' + art(iconOf(dish.cat), '') + '</span>' +
      '<span class="rm-dish-body">' +
        '<span class="rm-dish-name">' + esc(dish.name) + '</span>' +
        '<span class="rm-dish-meta">' + esc(catName(dish.cat).toLowerCase()) + ' · ' +
          (dish.time ? dish.time + ' мин' : 'без готовки') + ' · ' + dish.products + ' ' + prodWord(dish.products) + '</span>' +
        actions +
      '</span>' +
    '</article>';
  }

  function gridHtml(catId) {
    const list = dishesOf(catId);
    if (!list.length) return '<div class="rm-empty">В этой категории пока пусто.</div>';
    return '<div class="rm-grid">' + list.map(dishHtml).join('') + '</div>';
  }

  function railHtml() {
    const items = [{ id: 'all', name: 'Все' }].concat(CATEGORIES);
    return '<div class="rm-rail">' + items.map(function (cat) {
      return '<button class="rm-rail-item" data-cat="' + cat.id + '" aria-pressed="' +
        String((category || 'all') === cat.id) + '">' +
        (cat.icon ? art(cat.icon, '') : '') + '<span>' + esc(cat.name) + '</span></button>';
    }).join('') + '</div>';
  }

  function viewSwitchHtml() {
    return '<div class="rm-head-side">' +
      '<div class="rm-switch" role="group" aria-label="Вид каталога">' +
        '<button data-concept="tiles" aria-pressed="' + String(concept === 'tiles') + '">плитки</button>' +
        '<button data-concept="rail" aria-pressed="' + String(concept === 'rail') + '">рейка</button>' +
        '<button data-concept="list" aria-pressed="' + String(concept === 'list') + '">список</button>' +
      '</div>' +
      '<button class="btn btn-primary" id="rmNew">Новое блюдо</button>' +
    '</div>';
  }

  function renderContent() {
    const content = document.getElementById('rmContent');
    const rail = concept === 'rail';
    let body;

    if (concept === 'list') {
      body = '<div class="rm-label">Все блюда · ' + DISHES.length + '</div>' + gridHtml(null);
    } else if (rail) {
      body = '<div class="rm-label">Блюда</div><div class="rm-layout">' + railHtml() +
        '<div>' + '<div class="rm-label">' + esc(catName(category || 'all')) + ' · ' +
        dishesOf(category).length + '</div>' + gridHtml(category) + '</div></div>';
    } else if (category) {
      body = '<button class="rm-back" data-back>‹ Все категории</button>' +
        '<div class="rm-label">' + esc(catName(category)) + '</div>' + gridHtml(category);
    } else {
      body = '<div class="rm-label">Категории</div><div class="rm-tiles">' + CATEGORIES.map(tileHtml).join('') + '</div>';
    }

    content.innerHTML =
      '<div class="rm-head"><div><h1 class="rm-title">Блюда</h1>' +
      '<div class="rm-sub">7 категорий · ' + DISHES.length + ' блюд</div></div>' +
      (mobile ? '' : viewSwitchHtml()) + '</div>' +
      '<div class="rm-search">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>' +
        '<span>Найти блюдо…</span></div>' + body;
  }

  function renderBasket() {
    const bar = document.getElementById('rmBasket');
    const n = selected.size;
    bar.classList.toggle('is-on', n > 0);
    bar.innerHTML = '<span class="rm-basket-count">Выбрано <b>' + n + '</b> ' + (n === 1 ? 'блюдо' : 'блюд') + '</span>' +
      '<button class="rm-basket-clear" data-clear>Сбросить</button>' +
      '<button class="rm-basket-go" data-basket>В поход</button>';
  }

  function optionsHtml(group, list) {
    return list.map(function (item, i) {
      const sub = item.meta ? '<small>' + esc(item.meta) + '</small>' : '';
      return '<button class="rm-opt" data-group="' + group + '" data-index="' + i + '" aria-pressed="' +
        String(picked[group] === i) + '"><span>' + esc(item.name) + sub + '</span><span aria-hidden="true">›</span></button>';
    }).join('');
  }

  function renderSheet() {
    const overlay = document.getElementById('rmSheet');
    overlay.classList.toggle('is-open', !!sheet);
    if (!sheet) return;

    if (sheet === 'preview') {
      const dish = DISHES.filter(function (d) { return d.id === previewId; })[0];
      overlay.innerHTML = '<div class="rm-sheet" role="dialog" aria-modal="true" aria-label="Блюдо">' +
        '<div class="rm-sheet-head"><div><h2 class="rm-sheet-title">' + esc(dish.name) + '</h2>' +
        '<div class="rm-sheet-sub">' + esc(catName(dish.cat)) + ' · ' + dish.time + ' мин · ' + dish.products + ' ' + prodWord(dish.products) + '</div></div>' +
        '<button class="rm-x" data-close aria-label="Закрыть">×</button></div>' +
        '<div class="rm-options"><div class="rm-empty">Здесь будет рецепт и состав. В макете проверяем выбор и засылку.</div></div>' +
        '<div class="rm-sheet-foot">' +
          '<button class="rm-ghost" data-edit="' + dish.id + '">Редактировать</button>' +
          '<button class="rm-primary" data-pick="' + dish.id + '">В поход</button>' +
        '</div></div>';
      return;
    }

    if (sheet === 'delete') {
      const dish = DISHES.filter(function (d) { return d.id === previewId; })[0];
      overlay.innerHTML = '<div class="rm-sheet" role="dialog" aria-modal="true" aria-label="Удалить блюдо">' +
        '<div class="rm-sheet-head"><div><h2 class="rm-sheet-title">Удалить блюдо?</h2>' +
        '<div class="rm-sheet-sub">' + esc(dish.name) + '</div></div>' +
        '<button class="rm-x" data-close aria-label="Закрыть">×</button></div>' +
        '<div class="rm-options"><div class="rm-empty">Блюдо уйдёт из каталога. Блюда, уже добавленные в походы, не изменятся — там хранятся снимки.</div></div>' +
        '<div class="rm-sheet-foot"><button class="rm-ghost" data-close>Отмена</button>' +
        '<button class="rm-danger" data-delete>Удалить</button></div></div>';
      return;
    }

    const titles = ['Выберите поход', 'Выберите день', 'Выберите приём'];
    const lists = [TRIPS, DAYS, MEALS];
    overlay.innerHTML = '<div class="rm-sheet" role="dialog" aria-modal="true" aria-label="Куда положить блюда">' +
      '<div class="rm-sheet-head"><div><h2 class="rm-sheet-title">Куда положить?</h2>' +
      '<div class="rm-sheet-sub">Шаг ' + (step + 1) + ' из 3 · ' + esc(titles[step]) + '</div></div>' +
      '<button class="rm-x" data-close aria-label="Закрыть">×</button></div>' +
      '<div class="rm-steps">' + [0, 1, 2].map(function (i) {
        return '<span class="rm-step' + (i <= step ? ' is-on' : '') + '"></span>';
      }).join('') + '</div>' +
      '<div class="rm-options">' + optionsHtml(['trip', 'day', 'meal'][step], lists[step]) + '</div>' +
      '<div class="rm-sheet-foot">' +
        '<button class="rm-ghost" data-prev>' + (step === 0 ? 'Отмена' : 'Назад') + '</button>' +
        '<button class="rm-primary" data-next>' + (step === 2 ? 'Добавить ' + selected.size : 'Далее') + '</button>' +
      '</div></div>';
  }

  function renderDev() {
    document.querySelectorAll('[data-concept]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-concept') === concept));
    });
    document.querySelectorAll('.rm-top-switch [data-pos]').forEach(function (btn) {
      const pos = btn.getAttribute('data-pos');
      const on = pos === concept;
      btn.classList.toggle('is-on', on);
      if (btn.tagName === 'BUTTON') btn.setAttribute('aria-pressed', String(on));
    });
  }

  function render() {
    document.body.setAttribute('data-rm-concept', concept);
    renderContent();
    renderBasket();
    renderSheet();
    renderDev();
  }

  function closeSheet() {
    sheet = null;
    previewId = null;
    renderSheet();
  }

  document.addEventListener('click', function (event) {
    const devToggle = event.target.closest('#rmDevToggle');
    if (devToggle) {
      const body = document.getElementById('rmDevBody');
      const open = devToggle.getAttribute('aria-expanded') === 'true';
      devToggle.setAttribute('aria-expanded', String(!open));
      body.hidden = open;
      return;
    }

    const posBtn = event.target.closest('.rm-top-switch [data-pos="tiles"], .rm-top-switch [data-pos="rail"]');
    if (posBtn) {
      const next = posBtn.getAttribute('data-pos');
      if (concept !== next) {
        concept = next;
        category = null;
        selected.clear();
        closeSheet();
        render();
      }
      return;
    }

    if (event.target.closest('#rmNew')) {
      toast('Форма создания блюда — следующий экран');
      return;
    }

    const conceptBtn = event.target.closest('[data-concept]');
    if (conceptBtn) {
      concept = conceptBtn.getAttribute('data-concept');
      category = null;
      selected.clear();
      closeSheet();
      render();
      return;
    }

    if (event.target.closest('#rmTheme')) {
      const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      writeFlag('pv-theme', next);
      document.getElementById('rmTheme').textContent = next === 'light' ? 'Тема: светлая' : 'Тема: тёмная';
      return;
    }

    const catBtn = event.target.closest('.rm-cat[data-cat], .rm-rail-item[data-cat]');
    if (catBtn) {
      category = catBtn.getAttribute('data-cat');
      if (category === 'all') category = null;
      renderContent();
      return;
    }

    if (event.target.closest('[data-back]')) {
      category = null;
      renderContent();
      return;
    }

    const pick = event.target.closest('[data-select]');
    if (pick) {
      const id = pick.getAttribute('data-select');
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      render();
      return;
    }

    const editBtn = event.target.closest('[data-edit]');
    if (editBtn) {
      toast('Открываем редактирование блюда');
      return;
    }

    const removeBtn = event.target.closest('[data-remove]');
    if (removeBtn) {
      previewId = removeBtn.getAttribute('data-remove');
      sheet = 'delete';
      renderSheet();
      return;
    }

    if (event.target.closest('[data-delete]')) {
      const id = previewId;
      const idx = DISHES.map(function (d) { return d.id; }).indexOf(id);
      if (idx >= 0) DISHES.splice(idx, 1);
      selected.delete(id);
      closeSheet();
      render();
      toast('Блюдо удалено из каталога');
      return;
    }

    const preview = event.target.closest('[data-preview]');
    if (preview) {
      previewId = preview.getAttribute('data-preview');
      sheet = 'preview';
      renderSheet();
      return;
    }

    if (event.target.closest('[data-pick]')) {
      selected.add(event.target.closest('[data-pick]').getAttribute('data-pick'));
      closeSheet();
      render();
      toast('Блюдо добавлено в выбор — нажмите «В поход»');
      return;
    }

    if (event.target.closest('[data-clear]')) {
      selected.clear();
      render();
      return;
    }

    if (event.target.closest('[data-basket]')) {
      sheet = 'target';
      step = 0;
      renderSheet();
      return;
    }

    const opt = event.target.closest('[data-group]');
    if (opt) {
      picked[opt.getAttribute('data-group')] = Number(opt.getAttribute('data-index'));
      renderSheet();
      return;
    }

    if (event.target.closest('[data-prev]')) {
      if (step === 0) closeSheet(); else { step -= 1; renderSheet(); }
      return;
    }

    if (event.target.closest('[data-next]')) {
      if (step < 2) { step += 1; renderSheet(); return; }
      const dishWord = selected.size === 1 ? 'блюдо добавлено' : 'блюда добавлены';
      toast(selected.size + ' ' + dishWord + ' в «' + MEALS[picked.meal].name + ', ' + DAYS[picked.day].meta + '»');
      selected.clear();
      closeSheet();
      render();
      return;
    }

    if (event.target.closest('[data-close]') || event.target === overlay) { closeSheet(); }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeSheet();
  });

  const themeBtn = document.getElementById('rmTheme');
  if (themeBtn) themeBtn.textContent = document.documentElement.getAttribute('data-theme') === 'light' ? 'Тема: светлая' : 'Тема: тёмная';
  render();
})();

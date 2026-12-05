/**
 * Сборщики текстов: супы, бутерброды и роллы в лаваше, салаты.
 */
import { amount, cap, cleanName, find, g, ingredientAcc, ingredientLabel, joinRu, liters, note, portions, volume } from './recipe-text.mjs';
import { isFreezeDried, meatCan, fishCan, prepFor } from './recipe-families.mjs';

function waterOf(r) {
  return find(r, /Вода питьевая/i);
}

function description(r, kind) {
  return cap(r.name) + ' — ' + kind + ' на ' + portions(r) + '.';
}

/** Суп: сублимат/пакетик, горох/чечевица, мясо-овощной или рыбный. */
export function buildSoup(r) {
  const steps = [];
  const water = waterOf(r);
  const waterL = water ? water.v : 0.45;
  const dry = (r.ingredients || []).find((i) => /сублим|б\/п|Суп/i.test(i.ingredientName || ''));
  const meat = meatCan(r);
  const fish = fishCan(r);
  const potato = find(r, /Картофель сублимированный|Пюре быстрорастворимое|Картофель свежий/i);
  const pulse = find(r, /Горох колотый|Чечевица|Нут/i);
  const onion = find(r, /Лук репчатый|Лук сушёный/i);
  const carrot = find(r, /Морковь$/i);
  const tomato = find(r, /Томатная паста/i);
  const garlic = find(r, /Чеснок/i);
  const cheese = find(r, /Сыр плавленый|Сыр твёрдый/i);
  const vermicelli = find(r, /Вермишель|Лапша|Рис$/i);
  const spices = find(r, /Специи|Приправа/i);
  const cube = find(r, /Бульонный кубик/i);
  const croutons = find(r, /Сухарики/i);
  const pickle = find(r, /Огурцы маринованные/i);
  const olives = find(r, /Оливки/i);
  const lemon = find(r, /Лимон/i);

  if (isFreezeDried(r) && dry) {
    steps.push(
      'Вскипятите ' + liters(waterL) + ' воды в котелке' + (cube ? ', растворите ' + amount(cube) + ' бульонного кубика' : '') + '.',
      (cleanName(dry.n) ? 'Вскройте пакет «' + cleanName(dry.n) + '» и высыпьте содержимое в кипяток, помешивая, чтобы не было комков.' : 'Вскройте пакет и высыпьте содержимое в кипяток, помешивая, чтобы не было комков.'),
      'Варите 5–7 минут на слабом огне, изредка помешивая: сублимированные овощи набухают и оседают на дно.',
      'Снимите с огня, дайте постоять 3 минуты под крышкой — суп дойдёт до нужной густоты.' +
        (croutons ? ' Сухарики (' + g(croutons) + ') добавьте прямо в тарелку, иначе размокнут.' : ''),
      note('Воду для сублимата не доливайте «на глаз»: избыток даёт жидкий суп, а не более сытный.'),
    );
    return { instructions: steps.filter(Boolean), description: description(r, 'горячий суп из сублимата за 10 минут') };
  }

  if (pulse) {
    const prep = prepFor(pulse);
    steps.push(
      cap(prep || ('Отмерьте ' + g(pulse) + ' бобовых и промойте.')) + '.',
      (meat ? 'Тушёнку (' + amount(meat) + ') откройте и выложите мясо отдельно от жира. ' : '') + 'В котелке вскипятите ' + liters(waterL) + ' воды.',
      'Засыпьте бобовые в кипящую воду и варите' + (pulse.n.includes('горох') ? ' 35–40 минут' : pulse.n.includes('нут') ? ' 40–50 минут' : ' 15–20 минут') + ', снимая пену.' + note('Соль замедляет разваривание бобовых — солите в конце.'),
      'Пока варится, обжарьте ' + joinRu([onion && 'лук ' + amount(onion), carrot && 'морковь ' + amount(carrot)].filter(Boolean)) + (tomato ? ' с ' + g(tomato) + ' томатной пасты' : '') + ' 5–7 минут.',
      (potato ? 'Добавьте ' + g(potato) + ' картофеля и варите ещё 10 минут, затем зажарку.' : 'Добавьте зажарку в суп и варите ещё 7 минут.') +
        (garlic ? ' Чеснок ' + amount(garlic) + ' — в самом конце.' : ''),
      (meat ? 'Верните тушёнку, прогрейте 3 минуты и снимите с огня.' : (spices ? 'Добавьте ' + g(spices) + ' специй, прогрейте 3 минуты и снимите с огня.' : 'Прогрейте 3 минуты и снимите с огня.')) +
        (croutons ? ' Подавайте с сухариками.' : ''),
    );
    return { instructions: steps.filter(Boolean), description: description(r, 'густой суп на бобовых' + (meat ? ' с тушёнкой' : '')) };
  }

  // Мясо-овощной или рыбный суп: шаги строятся из фактического состава.
  const cabbage = find(r, /Капуста белокочанная/i);
  const beet = find(r, /Свёкла/i);
  const zucchini = find(r, /Кабачки/i);
  const bean = find(r, /Фасоль консерв/i);
  const base = [
    potato && 'картофель ' + g(potato),
    cabbage && 'капусту ' + g(cabbage),
    beet && 'свёклу ' + g(beet),
    carrot && 'морковь ' + amount(carrot),
    zucchini && 'кабачки ' + g(zucchini),
  ].filter(Boolean);
  const frying = [onion && 'лук ' + amount(onion), carrot && 'морковь ' + amount(carrot)].filter(Boolean);

  steps.push(
    (meat
      ? 'Вскройте ' + ingredientAcc(meat) + ' (' + amount(meat) + ') и разделите мясо и жир — жир пойдёт на зажарку. '
      : fish
        ? 'Откройте рыбные консервы (' + amount(fish) + '), но пока не разминайте: рыба пойдёт в суп в самом конце. '
        : '') +
      'В котелке вскипятите ' + liters(waterL) + ' воды' + (cube ? ' с ' + amount(cube) + ' бульонного кубика' : '') + '.',
    base.length > 0
      ? 'Заложите в кипяток ' + joinRu(base) + (potato ? ' — картофель варится 12–15 минут.' : '.') +
        (cabbage ? ' Капусту опускайте после картофеля: ей хватает 7 минут.' : '')
      : 'Пока закипает вода, выложите остальные продукты из состава рядом с котелком — суп собирается быстро.',
    frying.length > 0
      ? 'Зажарку сделайте на крышке котелка или отдельной сковороде: ' + joinRu(frying) + (tomato ? ' с ' + g(tomato) + ' томатной пасты' : '') +
        ' до золотистого цвета, 5–7 минут.' + (bean ? ' Фасоль (' + amount(bean) + ') добавьте к зажарке, откинув жидкость.' : '')
      : 'Пока варится основа, подготовьте остальные продукты из состава.',
    'Верните зажарку в суп' + (vermicelli ? ', добавьте ' + g(vermicelli) + ' и варите ещё 4–5 минут' : '') + '.' +
      (pickle ? ' Маринованные огурцы (' + g(pickle) + ') натрите и добавьте за 5 минут до конца — они дают кислинку.' : '') +
      (olives ? ' Оливки добавляйте за 2 минуты до конца.' : ''),
    (meat || fish
      ? 'Добавьте ' + (meat ? 'мясо из банки' : 'размятую рыбу') + ' и прогрейте 3 минуты, не давая бурно кипеть.' +
        (cheese ? ' Плавленый сыр ' + amount(cheese) + ' вмешайте на выключенном огне.' : '')
      : 'Посолите по вкусу' + (spices ? ' и добавьте ' + g(spices) + ' специй' : '') + '.') +
      (lemon ? ' Подавайте с долькой лимона.' : ''),
    note('Суп в походе солят в конце: тушёнка и кубик уже солёные, иначе пересолите.'),
  );
  return { instructions: steps.filter(Boolean), description: description(r, 'сборный походный суп на котелке') };
}

/** Бутерброд, тост, сэндвич на хлебцах. */
export function buildSandwich(r) {
  const bread = find(r, /Хлеб ржаной|Батон нарезной|Хлебцы зерновые|Галеты|Хлеб |Лаваш/i);
  const spread = find(r, /Паштет|Икра кабачковая|Икра лососевая|Масло сливочное|Аджика|Горчица|Майонез|Сгущёнка|Сгущёнка варёная|Мёд/i);
  const cheese = find(r, /Сыр твёрдый|Сыр плавленый|Сыр копчёный/i);
  const meat = find(r, /Колбаса|Сало|Шпроты|Тунец|Сардины|Джерки|Мясо сушёное|Ветчина/i);
  const veg = find(r, /Огурцы|Томаты|Зелень свежая/i);
  const garlic = find(r, /Чеснок/i);
  const lemon = find(r, /Лимон/i);
  const butter = find(r, /Масло сливочное/i);
  const steps = [];

  if (bread && /Хлебцы|Галеты/i.test(bread.n)) {
    steps.push(
      'Хлебцы (' + amount(bread) + ') разложите на ровной поверхности — они тонкие и ломаются под весом начинки, поэтому намазывайте от центра к краям.',
      (spread ? 'Размажьте по хлебцам ' + amount(spread) + ' ' + ingredientLabel(spread).toLowerCase() + ' ровным слоем.' : 'Подготовьте начинку.'),
      [meat && 'Выложите ' + amount(meat) + ' ' + ingredientLabel(meat).toLowerCase() + '.', cheese && 'Сыр (' + amount(cheese) + ') нарежьте тонкими ломтиками и положите сверху.', veg && 'Добавьте ' + cleanName(veg.n).toLowerCase() + '.'].filter(Boolean).join(' ') || 'Разложите начинку тонким слоем.',
      'Подавайте сразу: хлебцы через 10–15 минут от влажной начинки размякнут.',
    );
    return { instructions: steps.filter(Boolean), description: description(r, 'перекус на хлебцах без готовки') };
  }

  steps.push(
    'Нарежьте ' + (bread ? cleanName(bread.n).toLowerCase() : 'хлеб') + ' ломтями толщиной 1 см (' + (bread ? amount(bread) : 'по составу') + ').',
    (butter ? 'Подсушите ломтики на сухой сковороде или над углями по 1 минуте с каждой стороны. ' : 'Подсушите ломтики на сковороде, чтобы хлеб не размок от начинки. ') +
      (garlic ? 'Чеснок ' + amount(garlic) + ' разотрите с щепоткой соли и натрите тёплый хлеб.' : ''),
    (spread ? 'Намажьте ' + amount(spread) + ' ' + ingredientLabel(spread).toLowerCase() + ' — слой должен закрывать поры, тогда хлеб не потечёт.' : 'Подготовьте начинку.'),
    [meat && 'Сверху уложите ' + amount(meat) + ' ' + ingredientLabel(meat).toLowerCase() + '.', cheese && 'Сыр ' + amount(cheese) + ' — ломтиками.', veg && 'Добавьте ' + cleanName(veg.n).toLowerCase() + ' тонкими ломтиками.'].filter(Boolean).join(' ') || 'Разложите начинку.',
    lemon ? 'Полейте каплей лимона — он отбивает жирность.' + note('Маринованный огурец режьте вдоль, а не кружками: он не скатывается с бутерброда.') : note('Горчицу и аджику наносите точечно, под мясо: на открытом хлебе они жгут сильнее.'),
  );
  return { instructions: steps.filter(Boolean), description: description(r, 'сытный бутерброд на сковороде или у костра') };
}

/** Ролл в лаваше, хачапури, лобио. */
export function buildWrap(r) {
  const lavash = find(r, /Лаваш/i);
  const cheese = find(r, /Сыр твёрдый|Сыр плавленый/i);
  const meat = meatCan(r) || find(r, /Колбаса|Тушенка/i);
  const bean = find(r, /Фасоль/i);
  const grec = find(r, /Орехи грецкие/i);
  const adjika = find(r, /Аджика/i);
  const mustard = find(r, /Горчица/i);
  const mayo = find(r, /Майонез/i);
  const garlic = find(r, /Чеснок/i);
  const powder = find(r, /Яичный порошок/i);
  const water = waterOf(r);
  const butter = find(r, /Масло сливочное/i);
  const steps = [];

  if (/лобио/i.test(r.name)) {
    steps.push(
      'Фасоль (' + amount(bean || { v: 0, u: 'PCS' }) + ') откиньте на дуршлаг, сохранив часть жидкости.',
      'Орехи ' + g(grec) + ' истолките или порубите ножом — крупные куски дадут нужную текстуру.',
      'Разогрейте фасоль в котелке с чесноком (' + amount(garlic) + ') и специями 5–7 минут, подливая жидкость от фасоли по ложке.',
      'Снимите с огня, вмешайте орехи и зелень: на огне орех горчит.',
      'Подавайте тёплым, сбрызнув маслом.',
    );
    return { instructions: steps.filter(Boolean), description: description(r, 'густое блюдо из фасоли с орехами') };
  }

  if (/хачапури/i.test(r.name)) {
    steps.push(
      'Разведите ' + g(powder) + ' яичного порошка в ' + amount(water ? water : { v: 0.04, u: 'L' }) + ' воды и взбейте — это связка для начинки.',
      'Сыр ' + g(cheese) + ' натрите на крупной тёрке и смешайте с яичной массой.',
      'Лаваш разрежьте на листы 20×25 см, выложите начинку на одну половину и сложите конвертом.',
      'Обжарьте конверт на сковороде/крышке с ' + g(butter) + ' масла по 3 минуты с каждой стороны под нажимом лопатки.',
      'Разрежьте поперёк — из хачапури должен вытечь сыр.' + note('Нажим лопаткой — главное: без него сыр останется в центре, а края пересохнут.'),
    );
    return { instructions: steps.filter(Boolean), description: description(r, 'лаваш с расплавленным сыром на сковороде') };
  }

  steps.push(
    'Разложите ' + (lavash ? amount(lavash) + ' ' + cleanName(lavash.n).toLowerCase() : 'лаваш') + ' на сухой поверхности.',
    (mustard || mayo || adjika ? 'Промажьте ' + joinRu([mustard && amount(mustard) + ' горчицы', mayo && amount(mayo) + ' майонеза', adjika && amount(adjika) + ' аджики'].filter(Boolean)) + ' по всей площади — тонко, у краёв особенно.' : 'Подготовьте соус.'),
    (meat ? 'Выложите ' + amount(meat) + ' ' + ingredientLabel(meat).toLowerCase() + (garlic ? ' с ' + amount(garlic) + ' чеснока' : '') + '.' : 'Выложите начинку.') +
      (cheese ? ' Сыр ' + g(cheese) + ' — полосками, чтобы он плавился равномерно.' : ''),
    'Сверните рулет, подгибая края внутрь, и заверните в фольгу или обжарьте на сухой сковороде по 2 минуты с каждой стороны.',
    'Дайте 2 минуты отдохнуть и разрежьте пополам.' + note('Лаваш не любит лишней начинки: слой не толще 1 см, иначе рвётся.'),
  );
  return { instructions: steps.filter(Boolean), description: description(r, 'рулет в тонком лаваше') };
}

/** Салат из свежих или консервированных овощей. */
export function buildSalad(r) {
  const oil = find(r, /Масло подсолнечное|Масло оливковое/i);
  const cab = find(r, /Капуста белокочанная|Капуста/i);
  const cuke = find(r, /Огурцы свежие|Огурцы маринованные/i);
  const tomato = find(r, /Томаты свежие/i);
  const beet = find(r, /Свёкла/i);
  const carrot = find(r, /Морковь$/i);
  const onion = find(r, /Лук репчатый/i);
  const garlic = find(r, /Чеснок/i);
  const nuts = find(r, /Орехи грецкие/i);
  const salt = find(r, /Соль/i);
  const bean = find(r, /Фасоль/i);
  const croutons = find(r, /Сухарики/i);
  const adjika = find(r, /Аджика/i);
  const mayo = find(r, /Майонез/i);
  const steps = [
    (beet ? 'Свёклу (' + g(beet) + ') отварите заранее до мягкости или возьмите уже отваренную на маршруте, остудите и нарежьте тонкой соломкой. ' : '') +
      (cab ? 'Капусту (' + g(cab) + ') нашинкуйте тонко и помните с щепоткой ' + (salt ? g(salt) + ' ' : '') + 'соли, чтобы она дала сок. ' : '') +
      (cuke ? 'Огурцы (' + g(cuke) + ') нарежьте полукружьями. ' : '') +
      (tomato ? 'Томаты (' + g(tomato) + ') нарежьте крупными ломтями — мелкая нарезка даёт много сока. ' : ''),
    [carrot && 'Морковь ' + g(carrot) + ' натрите на крупной тёрке.', onion && 'Лук ' + amount(onion) + ' нарежьте тонкими полукольцами и залейте на 5 минут холодной водой, чтобы ушла горечь.'].filter(Boolean).join(' ') || 'Подготовьте остальные овощи.',
    bean ? 'Фасоль (' + amount(bean) + ') откиньте на дуршлаг и промойте, чтобы не было слизи.' : '',
    (garlic || nuts ? 'Заправка: ' + joinRu([garlic && 'чеснок ' + amount(garlic) + ' толчёный', nuts && 'толчёные орехи ' + g(nuts), oil && volume(oil.v) + ' масла', MayoOr(mayo)].filter(Boolean)) + ' — перемешайте.' : 'Заправка: ' + (oil ? volume(oil.v) + ' масла' : 'по вкусу') + '.'),
    'Соедините всё, посолите' + (adjika ? ', добавьте ' + amount(adjika) + ' аджики' : '') + ' и перемешайте перед самой подачей.' +
      (croutons ? ' Сухарики добавьте на тарелку, а не в салат.' : ''),
    note('Заправляйте за 5 минут до еды: быстрее — овощи не успеют дать сок, позже — капуста останется жёсткой.') +
      note('Соль добавляйте руками, по щепотке: в походе нет весов, а пересоленный салат уже не исправить.'),
  ];
  return { instructions: steps.filter(Boolean), description: description(r, 'свежий салат к горячему') };
}

function MayoOr(item) {
  return item ? 'майонез ' + amount(item) : null;
}

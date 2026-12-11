import { LayoutGrid } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * k1736 (S3, часть 2): мобильная ссылка-иконка «Категории» в шапке «Блюд».
 *
 * Макет — база, m-recipes.html: `<a class="icon-btn" aria-label="Категории (макет)"
 * href="m-recipes-market.html">` — сетка 2×2 слева от «＋». В m-recipes-market
 * шапка начинается сразу с переключателя вида; в приложении шапка одна на оба
 * макета, поэтому ссылка стоит на своём месте макета — левым краем до
 * переключателя вида.
 *
 * Куда ведёт: в списке категориального экрана нет (макет: list показывает
 * «Все блюда · N»), поэтому ссылка ведёт в «плитки» — в те же два макета, между
 * которыми ходит владелец. Категорию не сбрасываем: возврат в «плитки» — это и
 * есть «все категории».
 *
 * Вид — как у .icon-btn M-шапки: 44×44, рамка --line, радиус 12 (та же
 * геометрия, что у AppMenuButton рядом).
 */
export default function RecipesCategoriesLink() {
  return (
    <Link
      to="/recipes"
      className="icon-btn rm-cats-link"
      aria-label="Категории"
      title="Категории"
      data-testid="recipes-categories-link"
    >
      <LayoutGrid size={20} aria-hidden />
    </Link>
  );
}

import { Link } from 'react-router-dom';

import { pluralize } from '../../../utils/pluralize';

import SyncIcon from './SyncIcon';

/**
 * Блок «Что происходит само» `m-sync.html:40–51`.
 *
 * В макете интервал — «раз в 15 минут» (демо). Показываем реальную настройку
 * автосинка: по умолчанию 5 минут, может быть выключен (`syncSettings`).
 * Интервал плюрализуется: «раз в 1 минуту», «раз в 2 минуты», «раз в 5 минут»
 * (до правки при 1 мин печаталось «раз в 1 минут»).
 */
export default function SyncHelpSection({ intervalMin, enabled }: { intervalMin: number; enabled: boolean }) {
  const first = enabled
    ? `Правки уходят автоматически — раз в ${intervalMin} ${pluralize(intervalMin, ['минуту', 'минуты', 'минут'])} и сразу, когда появляется сеть.`
    : 'Правки уходят автоматически, когда появляется сеть, и по кнопке «Синхронизировать».';
  return (
    <details className="sync-help">
      <summary>
        Что происходит само
        <SyncIcon name="chevron" className="sync-caret" />
      </summary>
      <ul>
        <li>{first}</li>
        <li>Если на другом устройстве изменили другое место похода, сохраним оба изменения. Если то же самое — останется ваша офлайн-правка.</li>
        <li>Если правку нельзя отправить (нет прав или данные не подходят), она появится выше — с причиной и двумя действиями.</li>
      </ul>
      <p className="sync-backline">
        <Link to="/settings">Настройки синхронизации</Link>
      </p>
    </details>
  );
}

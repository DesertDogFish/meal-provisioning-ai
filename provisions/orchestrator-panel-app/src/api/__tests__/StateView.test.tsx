import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StateView } from '../StateView';
import { ToolError } from '../errors';
import { empty, errorState, loading, offlineState, ready } from '../screenState';

describe('StateView', () => {
  it('renders children for the ready state', () => {
    const html = renderToStaticMarkup(
      <StateView state={ready(7)}>{(value) => <p>данные {value}</p>}</StateView>,
    );
    expect(html).toContain('данные 7');
  });

  it('renders skeletons while loading', () => {
    const list = renderToStaticMarkup(<StateView state={loading<number>()}>{() => null}</StateView>);
    expect(list).toContain('aria-busy="true"');
    expect(list).toContain('sk-line');

    const board = renderToStaticMarkup(
      <StateView state={loading<number>()} skeleton="board">{() => null}</StateView>,
    );
    expect(board.match(/class="sk-col"/g)?.length).toBe(3);
    expect(board).toContain('sk-card');
  });

  it('renders the empty copy, reason and action', () => {
    const html = renderToStaticMarkup(
      <StateView
        state={empty<number>('событий нет')}
        empty={{ title: 'Журнал пуст', text: 'Событий пока нет', action: <button type="button">Создать</button> }}
      >
        {() => null}
      </StateView>,
    );
    expect(html).toContain('Журнал пуст');
    expect(html).toContain('Событий пока нет');
    expect(html).toContain('событий нет');
    expect(html).toContain('Создать');
  });

  it('renders the error with reason, hint, retry and log', () => {
    const retry = vi.fn();
    const error = new ToolError({ code: 'server', message: 'Сервис не отвечает', hint: 'повтори позже' });
    const html = renderToStaticMarkup(
      <StateView state={errorState<number>(error)} onRetry={retry} onShowLog={() => undefined}>
        {() => null}
      </StateView>,
    );
    expect(html).toContain('Сервис не отвечает');
    expect(html).toContain('повтори позже');
    expect(html).toContain('Повторить');
    expect(html).toContain('Показать лог');
  });

  it('keeps the last snapshot under the offline bar', () => {
    const html = renderToStaticMarkup(
      <StateView state={offlineState({ lastData: 3 })}>{(value) => <p>снимок {value}</p>}</StateView>,
    );
    expect(html).toContain('Нет связи с плагином');
    expect(html).toContain('снимок 3');

    const noData = renderToStaticMarkup(
      <StateView state={offlineState<number>()}>{() => null}</StateView>,
    );
    expect(noData).toContain('Данные не загружены');
  });

  it('keeps the last snapshot under the error bar', () => {
    const html = renderToStaticMarkup(
      <StateView state={errorState(new Error('boom'), 4)}>{(value) => <p>снимок {value}</p>}</StateView>,
    );
    expect(html).toContain('Не удалось обновить: boom');
    expect(html).toContain('снимок 4');
  });
});

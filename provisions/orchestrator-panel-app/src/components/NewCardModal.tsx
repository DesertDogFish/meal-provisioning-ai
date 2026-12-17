/* D3 · модалка создания карточки: та же форма, что в S11, но на React-состоянии. */
import { useState } from 'react';
import {
  AGENTS,
  CARD_TYPES,
  COLUMNS,
  PRIORITIES,
  SIZES,
  SIZE_ESTIMATE,
  nextCardId,
  type CardSize,
  type CardType,
  type ColumnId,
  type Priority,
} from './panelData';
import { usePanel } from './panelStore';
import { RawStyle } from './RawStyle';

export function NewCardModal() {
  const { state, closeModal, addCard, toast } = usePanel();
  const preset = state.modal?.kind === 'new-card' ? state.modal : undefined;
  const [title, setTitle] = useState('');
  const [type, setType] = useState<CardType>('feat');
  const [priority, setPriority] = useState<Priority>('P2');
  const [size, setSize] = useState<CardSize>('C2');
  const [column, setColumn] = useState<ColumnId>(preset?.columnId ?? 'triage');
  const [agent, setAgent] = useState('lead');
  const [epic, setEpic] = useState(preset?.epicId ?? '');
  const [release, setRelease] = useState(state.activeRelease);
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('## Что нужно\n\n## Как проверить\n');

  const epics = state.cards.filter((card) => state.epicChildren[card.id]);

  function submit() {
    const text = title.trim();
    if (!text) {
      toast('warning', 'Нужен заголовок', 'Заполни поле «Заголовок»');
      return;
    }
    addCard(
      {
        id: nextCardId(state.cards),
        columnId: column,
        type,
        priority,
        size,
        status: 'waiting',
        agent,
        estimate: SIZE_ESTIMATE[size],
        title: text,
        epic: epic ? 'mint' : undefined,
        epicRole: epic ? 'child' : undefined,
        release: release || undefined,
        tags: tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        description,
      },
      epic || undefined,
    );
    closeModal();
  }

  return (
    <>
      <RawStyle screenKey="11-new-card" />
      <div className="modal-backdrop" aria-hidden="true" onClick={closeModal} />
      <div className="modal nc-modal" role="dialog" aria-modal="true" aria-labelledby="d3-new-card-title">
        <div className="modal-head">
          <h1 className="modal-title" id="d3-new-card-title">
            Новая карточка
          </h1>
          <button className="btn-icon" type="button" aria-label="Закрыть форму" onClick={closeModal}>
            <i className="i i-x" aria-hidden="true" />
          </button>
        </div>

        <div className="nc-body">
          <form
            className="nc-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="field">
              <label className="field-label" htmlFor="d3-nc-title">
                Заголовок
              </label>
              <input
                className="input"
                id="d3-nc-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Коротко: что и зачем"
                required
              />
            </div>

            <div className="field">
              <span className="field-label">Тип</span>
              <div className="type-picker" role="radiogroup" aria-label="Тип карточки">
                {CARD_TYPES.map((item) => (
                  <label className="type-option" key={item}>
                    <input type="radio" name="d3-nc-type" checked={type === item} onChange={() => setType(item)} />
                    <span className="type-chip" data-type={item}>
                      {item}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="nc-grid nc-grid--2">
              <div className="field">
                <span className="field-label">Критичность</span>
                <div className="prio-picker" role="radiogroup" aria-label="Критичность">
                  {PRIORITIES.map((item) => (
                    <label className="prio-option" key={item}>
                      <input type="radio" name="d3-nc-prio" checked={priority === item} onChange={() => setPriority(item)} />
                      <span className="prio-chip">
                        <i className="crit-dot" data-priority={item} aria-hidden="true" />
                        {item}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="field-label">Сложность</span>
                <div className="seg" role="group" aria-label="Сложность">
                  {SIZES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={size === item ? 'is-active' : ''}
                      aria-pressed={size === item}
                      onClick={() => setSize(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="nc-grid nc-grid--3">
              <div className="field">
                <label className="field-label" htmlFor="d3-nc-column">
                  Колонка
                </label>
                <div className="select-wrap">
                  <select className="select" id="d3-nc-column" value={column} onChange={(event) => setColumn(event.target.value as ColumnId)}>
                    {COLUMNS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="d3-nc-agent">
                  Агент
                </label>
                <div className="select-wrap">
                  <select className="select" id="d3-nc-agent" value={agent} onChange={(event) => setAgent(event.target.value)}>
                    {AGENTS.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="d3-nc-release">
                  Релиз
                </label>
                <input className="input" id="d3-nc-release" type="text" value={release} onChange={(event) => setRelease(event.target.value)} placeholder="Без релиза" />
              </div>
            </div>

            <div className="nc-grid nc-grid--2">
              <div className="field">
                <label className="field-label" htmlFor="d3-nc-epic">
                  Эпик
                </label>
                <div className="select-wrap">
                  <select className="select" id="d3-nc-epic" value={epic} onChange={(event) => setEpic(event.target.value)}>
                    <option value="">Без эпика</option>
                    {epics.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.id} · {item.title}
                      </option>
                    ))}
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="d3-nc-tags">
                  Теги
                </label>
                <input
                  className="input"
                  id="d3-nc-tags"
                  type="text"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="через запятую"
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="d3-nc-desc">
                Описание
              </label>
              <div className="md-editor nc-editor">
                <div className="md-toolbar" role="toolbar" aria-label="Форматирование описания">
                  <span className="md-hint">Markdown</span>
                </div>
                <textarea
                  className="md-area"
                  id="d3-nc-desc"
                  aria-label="Описание карточки"
                  spellCheck={false}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </div>
          </form>
        </div>

        <div className="modal-foot">
          <span className="nc-foot-hint">Карточка получит id и появится на доске.</span>
          <div className="modal-actions">
            <button className="btn btn-secondary" type="button" onClick={closeModal}>
              Отмена
            </button>
            <button className="btn btn-primary" type="button" onClick={submit}>
              <i className="i i-plus" aria-hidden="true" />
              Создать карточку
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

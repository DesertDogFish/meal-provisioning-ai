/* Triage-флайаут: разбор карточки - оценка C с прогнозом, потоки по моделям,
   декомпозиция дочерних, обоснование и два исхода: в Todo или остаться в Triage
   с причиной. Данные идут через TriageApi (src/api/triage): мок-бэкенд по
   умолчанию, настоящий транспорт подключается заменой аргумента. Сырые экраны
   владельца не переписываются: форма добавляет свои элементы поверх стилей
   07-sidebar (sb-flyout из app.css). */
import { useMemo, useState } from 'react';

import { toToolError, type ToolError } from '../api/errors';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';
import {
  TRIAGE_SIZES,
  createTriageApi,
  forecastMinutes,
  forecastText,
  hasTriageErrors,
  streamTotal,
  validateTriageDraft,
  wipFree,
  type TriageApi,
  type TriageApplyResult,
  type TriageChild,
  type TriageErrors,
  type TriageModel,
  type TriageOutcome,
  type TriagePlan,
  type TriageSize,
  type TriageStream,
  type TriageWip,
} from '../api/triage';

/* новые элементы этого среза: у макета владельца их ещё нет */
const TRIAGE_CSS = `
.triage-flyout { width: 460px; }
.triage-form { display: flex; flex-direction: column; gap: 12px; }
.triage-card { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
.triage-card-id { color: var(--accent-ink); font-weight: 600; }
.triage-card-title { flex: 1 1 100%; margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
.triage-fieldset { margin: 0; padding: 0; border: 0; }
.triage-block { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); }
.triage-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.triage-block-title { margin: 0; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
.triage-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
.triage-meta.is-over { color: var(--danger-ink); font-weight: 600; }
.triage-rows { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.triage-row { display: flex; align-items: center; gap: 6px; }
.triage-row .select { flex: 1 1 auto; min-width: 0; }
.triage-count { width: 64px; flex: none; }
.triage-child { display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; border: 1px dashed var(--border); border-radius: var(--r-card); }
.triage-child-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.triage-order { display: inline-grid; place-items: center; min-width: 18px; height: 18px; border-radius: var(--r-pill); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 600; }
.triage-child-foot { display: flex; align-items: center; gap: 6px; }
.triage-child-foot .select { flex: 0 1 190px; }
.triage-textarea { min-height: 64px; resize: vertical; }
.triage-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
.triage-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.triage-alert { display: flex; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); font-size: var(--fs-small); line-height: var(--lh-small); }
.triage-alert.is-error { border-color: var(--danger); background: var(--danger-soft); color: var(--danger-ink); }
.triage-alert.is-ok { border-color: var(--success); background: var(--success-soft); color: var(--success-ink); }
.triage-alert p { margin: 0; }
.triage-alert-title { font-weight: 600; }
`;

/* ---------- мелкие части формы ---------- */

function nextStreamId(streams: readonly TriageStream[]): string {
  const used = new Set(streams.map((stream) => stream.id));
  let number = streams.length + 1;
  while (used.has('s' + number)) number += 1;
  return 's' + number;
}

function estimateOptions(baseMinutes: Record<TriageSize, number>) {
  return TRIAGE_SIZES.map((size) => (
    <option key={size} value={size}>
      {size} · ~{baseMinutes[size]} мин
    </option>
  ));
}

interface EstimatePickerProps {
  value: TriageSize | null;
  baseMinutes: Record<TriageSize, number>;
  onChange: (value: TriageSize) => void;
  error?: string;
}

function EstimatePicker({ value, baseMinutes, onChange, error }: EstimatePickerProps) {
  return (
    <fieldset className="field triage-fieldset">
      <legend className="field-label">Оценка сложности</legend>
      <div className="seg" role="group" aria-label="Оценка C1-C5">
        {TRIAGE_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            className={value === size ? 'is-active' : ''}
            aria-pressed={value === size}
            onClick={() => onChange(size)}
          >
            {size}
          </button>
        ))}
      </div>
      <p className="field-hint" aria-live="polite">
        {value ? 'Прогноз ' + forecastText(value, baseMinutes) : 'Оценка обязательна: прогноз появится после выбора'}
      </p>
      {error ? <p className="triage-error" role="alert">{error}</p> : null}
    </fieldset>
  );
}

interface StreamsEditorProps {
  streams: TriageStream[];
  models: TriageModel[];
  wip: TriageWip;
  onChange: (streams: TriageStream[]) => void;
  error?: string;
}

function StreamsEditor({ streams, models, wip, onChange, error }: StreamsEditorProps) {
  const total = streamTotal(streams);
  const update = (index: number, patch: Partial<TriageStream>) =>
    onChange(streams.map((stream, at) => (at === index ? { ...stream, ...patch } : stream)));
  const remove = (index: number) => onChange(streams.filter((_, at) => at !== index));
  const add = () =>
    onChange([...streams, { id: nextStreamId(streams), model: models[0]?.id ?? '', count: 1 }]);

  return (
    <section className="triage-block" aria-label="Потоки">
      <div className="triage-block-head">
        <h3 className="triage-block-title">Потоки</h3>
        <span className={'triage-meta' + (total > wip.limit ? ' is-over' : '')}>
          {total} из WIP {wip.limit} · свободно {wipFree(wip)}
        </span>
      </div>
      {streams.length ? (
        <ul className="triage-rows">
          {streams.map((stream, index) => (
            <li className="triage-row" key={stream.id}>
              <select
                className="select"
                aria-label={'Модель потока ' + (index + 1)}
                value={stream.model}
                onChange={(event) => update(index, { model: event.target.value })}
              >
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label} · свободно {model.free}
                  </option>
                ))}
              </select>
              <input
                className="input triage-count"
                type="number"
                min={1}
                step={1}
                aria-label={'Воркеров в потоке ' + (index + 1)}
                value={stream.count}
                onChange={(event) => update(index, { count: Number(event.target.value) })}
              />
              <button className="btn-icon" type="button" aria-label={'Удалить поток ' + (index + 1)} onClick={() => remove(index)}>
                <i className="i i-x" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="field-hint">Потоков нет: карточка пойдёт одним потоком по умолчанию.</p>
      )}
      <button className="btn btn-secondary btn-sm" type="button" onClick={add} disabled={!models.length}>
        <i className="i i-plus" aria-hidden="true" />
        Добавить поток
      </button>
      {error ? <p className="triage-error" role="alert">{error}</p> : null}
    </section>
  );
}

interface ChildrenEditorProps {
  children: TriageChild[];
  baseMinutes: Record<TriageSize, number>;
  onChange: (children: TriageChild[]) => void;
  errors: TriageErrors | null;
}

function ChildrenEditor({ children, baseMinutes, onChange, errors }: ChildrenEditorProps) {
  const update = (index: number, patch: Partial<TriageChild>) =>
    onChange(children.map((child, at) => (at === index ? { ...child, ...patch } : child)));
  const remove = (index: number) => onChange(children.filter((_, at) => at !== index));
  const add = () => onChange([...children, { title: '', note: '', estimate: 'C2' }]);

  return (
    <section className="triage-block" aria-label="Дочерние карточки">
      <div className="triage-block-head">
        <h3 className="triage-block-title">Декомпозиция</h3>
        <span className="triage-meta">{children.length} дочерних</span>
      </div>
      {children.length ? (
        <ol className="triage-rows">
          {children.map((child, index) => {
            const row = errors?.childRows[index];
            return (
              <li className="triage-child" key={index}>
                <div className="triage-child-head">
                  <span className="triage-order">{index + 1}</span>
                  <button className="btn-icon" type="button" aria-label={'Удалить дочернюю ' + (index + 1)} onClick={() => remove(index)}>
                    <i className="i i-x" aria-hidden="true" />
                  </button>
                </div>
                <input
                  className="input"
                  aria-label={'Заголовок дочерней ' + (index + 1)}
                  placeholder="Заголовок"
                  value={child.title}
                  onChange={(event) => update(index, { title: event.target.value })}
                />
                {row?.title ? <p className="triage-error" role="alert">{row.title}</p> : null}
                <input
                  className="input"
                  aria-label={'Кратко о дочерней ' + (index + 1)}
                  placeholder="Кратко: что сделать"
                  value={child.note}
                  onChange={(event) => update(index, { note: event.target.value })}
                />
                {row?.note ? <p className="triage-error" role="alert">{row.note}</p> : null}
                <div className="triage-child-foot">
                  <select
                    className="select"
                    aria-label={'Оценка дочерней ' + (index + 1)}
                    value={child.estimate}
                    onChange={(event) => update(index, { estimate: event.target.value as TriageSize })}
                  >
                    {estimateOptions(baseMinutes)}
                  </select>
                  <span className="triage-meta">~{forecastMinutes(child.estimate, baseMinutes)} мин</span>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="field-hint">Дочерних нет: разбор без декомпозиции не применяется.</p>
      )}
      <button className="btn btn-secondary btn-sm" type="button" onClick={add}>
        <i className="i i-plus" aria-hidden="true" />
        Добавить дочернюю
      </button>
      {errors?.children ? <p className="triage-error" role="alert">{errors.children}</p> : null}
    </section>
  );
}

/* ---------- форма разбора ---------- */

interface TriageFormProps {
  plan: TriagePlan;
  api: TriageApi;
  onApplied?: (result: TriageApplyResult) => void;
}

function TriageForm({ plan, api, onApplied }: TriageFormProps) {
  const [estimate, setEstimate] = useState<TriageSize | null>(plan.draft.estimate);
  const [streams, setStreams] = useState<TriageStream[]>(plan.draft.streams);
  const [children, setChildren] = useState<TriageChild[]>(plan.draft.children);
  const [rationale, setRationale] = useState(plan.draft.rationale);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<TriageErrors | null>(null);
  const [serverError, setServerError] = useState<ToolError | null>(null);
  const [pending, setPending] = useState<TriageOutcome | null>(null);
  const [applied, setApplied] = useState<TriageApplyResult | null>(null);

  const busy = pending !== null || applied !== null;

  async function submit(outcome: TriageOutcome) {
    const nextErrors = validateTriageDraft({ estimate, streams, children, reason, outcome }, plan.wip);
    setErrors(nextErrors);
    setServerError(null);
    if (!estimate || hasTriageErrors(nextErrors)) return;

    setPending(outcome);
    try {
      const result = await api.apply({
        cardId: plan.card.id,
        outcome,
        estimate,
        streams,
        children,
        rationale: rationale.trim(),
        ...(outcome === 'keep' ? { reason: reason.trim() } : {}),
      });
      setApplied(result);
      onApplied?.(result);
    } catch (error) {
      setServerError(toToolError(error));
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      className="triage-form"
      aria-label="Разбор карточки"
      onSubmit={(event) => {
        event.preventDefault();
        void submit('todo');
      }}
    >
      <header className="triage-card">
        <span className="triage-card-id mono">{plan.card.id}</span>
        <span className="tag">{plan.card.priority}</span>
        <h2 className="triage-card-title">{plan.card.title || 'Без названия'}</h2>
        {plan.card.reason ? <p className="field-hint">Оставлена в Triage: {plan.card.reason}</p> : null}
      </header>

      <EstimatePicker value={estimate} baseMinutes={plan.baseMinutes} onChange={setEstimate} error={errors?.estimate} />

      <StreamsEditor streams={streams} models={plan.models} wip={plan.wip} onChange={setStreams} error={errors?.streams} />

      <ChildrenEditor children={children} baseMinutes={plan.baseMinutes} onChange={setChildren} errors={errors} />

      <div className="field">
        <label className="field-label" htmlFor="triage-rationale">Обоснование</label>
        <textarea
          className="input triage-textarea"
          id="triage-rationale"
          placeholder="Почему такая оценка, потоки и декомпозиция"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="triage-reason">Причина, если оставить в Triage</label>
        <input
          className="input"
          id="triage-reason"
          type="text"
          placeholder="Чего не хватает для разбора"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {errors?.reason ? <p className="triage-error" role="alert">{errors.reason}</p> : null}
      </div>

      {serverError ? (
        <div className="triage-alert is-error" role="alert">
          <i className="i i-alert" aria-hidden="true" />
          <div>
            <p className="triage-alert-title">Сервер не принял разбор</p>
            <p>{serverError.message}</p>
            {serverError.hint ? <p>{serverError.hint}</p> : null}
          </div>
        </div>
      ) : null}

      {applied ? (
        <div className="triage-alert is-ok" role="status">
          <i className="i i-check" aria-hidden="true" />
          <div>
            <p className="triage-alert-title">
              {applied.outcome === 'todo' ? 'Разбор применён: карточка в Todo' : 'Карточка оставлена в Triage'}
            </p>
            <p>{applied.message}</p>
          </div>
        </div>
      ) : null}

      <footer className="sb-flyout-foot triage-actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => { void submit('keep'); }}>
          {pending === 'keep' ? 'Оставляю…' : 'Оставить в Triage'}
        </button>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {pending === 'todo' ? 'Применяю…' : 'Применить разбор'}
        </button>
      </footer>
    </form>
  );
}

/* ---------- флайаут ---------- */

export interface TriageFlyoutProps {
  cardId: string;
  api?: TriageApi;
  onClose?: () => void;
  onApplied?: (result: TriageApplyResult) => void;
}

export function TriageFlyout({ cardId, api, onClose, onApplied }: TriageFlyoutProps) {
  const client = useMemo<TriageApi>(() => api ?? createTriageApi(), [api]);
  const { state, reload } = useAsyncQuery<TriagePlan>(
    () => client.plan(cardId),
    [client, cardId],
    { emptyWhen: (plan) => plan.card.column !== 'triage' },
  );

  return (
    <aside className="sb-flyout sb-flyout-left triage-flyout" aria-label="Разбор карточки в Triage">
      <style>{TRIAGE_CSS}</style>
      <div className="sb-flyout-head">
        <span className="sb-flyout-title">Разбор Triage</span>
        {onClose ? (
          <button className="btn-icon" type="button" aria-label="Свернуть Triage" onClick={onClose}>
            <i className="i i-x" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <div className="sb-flyout-body">
        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{ title: 'Карточка уже не в Triage', text: 'Разбор применяется только к карточкам колонки Triage.' }}
        >
          {(plan) => <TriageForm key={plan.card.id + ':' + plan.card.column} plan={plan} api={client} onApplied={onApplied} />}
        </StateView>
      </div>
    </aside>
  );
}

import Modal from '../Modal';

import { ContentFields, InfoFields, Summary } from './RecipeEditorParts';
import type { RecipeForm } from './useRecipeForm';

/**
 * k2479: веб-ветка редактора блюда по макету recipe-editor-web.html.
 *
 * Две колонки: слева «что это за блюдо», справа «из чего и как»; каждая
 * скроллится отдельно, шапка и подвал не сжимаются. Стили — только
 * recipe-editor-web.css под скоупом #recipe-editor.
 */
export function RecipeEditorWeb({ form }: { form: RecipeForm }) {
  return (
    <Modal onClose={form.onClose}>
      <div className="modal re" id="recipe-editor" role="dialog" aria-modal="true" aria-labelledby="re-title">
        <div className="modal-head re-head">
          <div className="re-head-text">
            <div className="modal-title" id="re-title">{form.title}</div>
            <div className="modal-sub">Состав обязателен — без него блюдо не сохранится. Рецепт можно дописать позже</div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-sm btn-ghost re-close"
            aria-label="Закрыть редактор"
            onClick={form.onClose}
          >
            ✕
          </button>
        </div>

        <div className="modal-body re-body">
          <div className="re-col re-col--info">
            <InfoFields form={form} />
          </div>
          <div className="re-col re-col--content">
            <ContentFields form={form} />
          </div>
        </div>

        <div className="modal-foot re-foot">
          <Summary form={form} />
          <div className="re-foot-actions">
            <button type="button" className="btn btn-soft" onClick={form.onClose}>Отмена</button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void form.handleSave()}
              disabled={form.saving}
            >
              {form.saving ? 'Сохранение…' : form.isEdit ? 'Сохранить изменения' : 'Сохранить блюдо'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default RecipeEditorWeb;

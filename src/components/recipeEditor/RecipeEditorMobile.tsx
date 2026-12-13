import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft } from 'lucide-react';

import { lockBodyScroll, unlockBodyScroll } from '../Modal';

import { ContentFields, InfoFields } from './RecipeEditorParts';
import type { RecipeForm } from './useRecipeForm';

/**
 * k2479: мобильная ветка редактора блюда по макету m-recipe-editor.html.
 *
 * Это полноэкранный экран, а не шит: полей много, шит на 88vh заставлял бы
 * скроллить внутри скролла. Шапка sticky, подвал fixed с одной кнопкой,
 * выход — «‹» (крестика и «Отмены» на телефоне нет, как на других подэкранах).
 * Стили — только recipe-editor-mobile.css под скоупом [data-recipe-editor].
 */
export function RecipeEditorMobile({ form }: { form: RecipeForm }) {
  useEffect(() => {
    lockBodyScroll();
    return unlockBodyScroll;
  }, []);

  return createPortal(
    <div className="re-screen" data-recipe-editor>
      <div className="re-top">
        <button type="button" className="re-close" aria-label="Назад" onClick={form.onClose}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h1 className="re-title">{form.titleMobile}</h1>
      </div>

      <div className="re-body">
        <InfoFields form={form} />
        <ContentFields form={form} />
      </div>

      <div className="re-foot">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void form.handleSave()}
          disabled={form.saving}
        >
          {form.saving ? 'Сохранение…' : form.isEdit ? 'Сохранить изменения' : 'Сохранить блюдо'}
        </button>
      </div>
    </div>,
    document.body,
  );
}

export default RecipeEditorMobile;

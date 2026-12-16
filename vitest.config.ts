import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// k3287: пул и изоляция заданы явно. pool 'forks' (дефолт) создавал happy-dom на каждый
// файл: 309 созданий, ~130-140 с, 49-50% времени прогона. 'vmThreads' держит environment
// на воркер, а изоляцию файла даёт VM-контекст. isolate: false нельзя - общий happy-dom
// валит сотни файлов. 8 воркеров - только в CI (требование эпика); локально дефолт по ядрам:
// выигрыша от 8 нет (6.16 с против 5.77-6.21 с на 16 ядрах).
const isCI = Boolean(process.env.CI);

export default defineConfig({
  plugins: [react()] as any,
  test: {
    pool: 'vmThreads',
    isolate: true,
    maxWorkers: isCI ? 8 : undefined,
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,jsx,tsx}'],
    exclude: [
      'node_modules/**',
      'dist/**',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'src/test/',
      ],
      // Гейт R5 (PLAN.md, Фаза 10 п.5): точечные пороги lines ≥80% на зоне
      // изменения — src/utils/**, src/api/** и новые компоненты.
      // perFile: true — порог проверяется по КАЖДОМУ файлу, поэтому legacy
      // (страницы, модалки без тестов) не может «скрыть» провал новой кода,
      // а новый код не может спрятаться за общим процентом папки.
      // Порог применяется только к файлам из `include`: файлы вне зоны
      // изменения в гейт не входят (R5: «не гнаться за 100% legacy»).
      thresholds: {
        lines: 80,
        // BL-34 (R5): thresholds.branches рассмотрен. Глобально ветви покрыты на
        // ~86%, но ≥15 файлов из include имеют <80% ветвей (focusTrap 38%, ...),
        // поэтому perFile-порог по ветвям сейчас валит сборку. Оставлен только
        // lines (perFile); ветви отложены до роста покрытия (шаги 6/10).
        perFile: true,
      },
      include: [
        // src/api: зона изменения MODE-сьюта (mockServer.ts и модули mock*, выделенные
        // в подзадаче 25 аудита, — legacy-мок, вне гейта по правилу R5 «не гнаться за
        // legacy»; его контракт-тесты MOCK-01..03 и mock-parity-сьюты)
        'src/api/client.ts',
        // frontend-logging (k3609): структурный логгер, redaction, буфер, отправка,
        // перехват fetch и dev-панель - зона изменения этой задачи.
        'src/api/httpLogger.ts',
        'src/utils/logTypes.ts',
        'src/utils/logRedaction.ts',
        'src/utils/logBuffer.ts',
        'src/utils/logTransport.ts',
        'src/utils/logger.ts',
        'src/utils/debugLogPanel.ts',
        // подзадача 24 (аудит 29.10.2026): модули, выделенные из client.ts
        'src/api/authInterceptor.ts',
        'src/api/modeResolver.ts',
        'src/api/problemDetailParser.ts',
        'src/api/mode.ts',
        'src/api/watchdog.ts',
        // k1645: персистентность mock-состояния (IndexedDB) — зона изменения,
        // каталог/рецепты/правки переживают reload. Тесты: mockStateSnapshot.test.ts,
        // mockPersistence.test.ts (снимок, миграция v1→v2, гидратация, сброс).
        'src/api/mockStateSnapshot.ts',
        'src/api/mockPersistence.ts',
        // k1648: синхронный WAL отметок «куплено» (localStorage) — зона изменения.
        // Тесты: boughtWal.test.ts (все ветки, включая недоступный localStorage),
        // tripStaging.boughtWal.test.ts (обрыв до коммита Dexie → reload → отметка).
        'src/offline/boughtWal.ts',
        
        // src/utils: математика/расчёты (errorHandler/errors/validation — legacy, вне гейта)
        'src/utils/calc.ts',
        'src/utils/calculations.ts',
        // Release-1.0 (UI-consistency): единый формат чисел/единиц — зона изменения
        'src/utils/format.ts',
        // k1828: импорт товаров файлом (CSV/XLSX) — зона изменения
        'src/utils/productImportFile.ts',
        // новые компоненты, выделенные в Фазе 10
        'src/components/ProductTable.tsx',
        // k3654: фиксированный слой статус-плашек (вне потока) - зона изменения
        'src/components/StatusBanners.tsx',
        // BL-16: extracted product create/edit modal
        'src/components/ProductFormModal.tsx',
        // bugs-products-catalog п.4: мультиселект фильтра категорий
        'src/components/CustomMultiSelect.tsx',
        // BL-63 (аудит 02.11.2026, подзадача 7): алерты на токенах — зона изменения
        'src/components/ProblemDetailAlert.tsx',
        'src/components/ApiModeBadge.tsx',
        'src/components/DateRange.tsx',
        'src/components/NumberField.tsx',
        // админ-редактор блюд (экран «Каталог блюд»)
        'src/components/RecipeEditorModal.tsx',
        // Патч «UX-список 26.10» (R5): новые утилиты и компоненты
        'src/utils/rowSort.ts',
        'src/utils/menuOverlay.ts',
        'src/utils/manualItems.ts',
        'src/utils/checklist.ts',
        'src/components/AmountInput.tsx',
        // bugs-trip-menu-stage п.4: общий блок «поиск + кол-во + добавить»
        'src/components/ProductAddRow.tsx',
        // Fix-3 (список 26.10, итерация 3): готовность похода, ввод чека суммой, CSV-экспорт
        'src/utils/readiness.ts',
        'src/utils/checkInput.ts',
        'src/utils/checkExport.ts',
        // Fix-5: тултипы-формулы, единая шапка вкладок, серверные исключения (R2-2)
        'src/components/InfoTip.tsx',
        'src/components/TabHeader.tsx',
        'src/api/shoppingExclusions.ts',
        // Fix-6 (список 26.10, итерация 6): правки состава в расчётах, свободные
        // единицы факта, подтверждения удалений
        'src/utils/recipeEdits.ts',
        'src/utils/checkUnits.ts',
        'src/components/FreeAmountInput.tsx',
        'src/components/ConfirmDialog.tsx',
      'src/components/ScreenStateViews.tsx',
      'src/components/ScreenState.ts',
      'src/components/compositionRowModel.ts',
        // Fix-7 (список 26.10, итерация 7): портал-позиция дропдаунов, кнопка «наверх»
        'src/utils/dropdownPos.ts',
        'src/components/ScrollTopButton.tsx',
        'src/components/mobile/ScrollTopButton.tsx',
        // plans/done/2026-10-29-ui-nowrap-and-mobile.md (R5): чеклист-компонент,
        // поповер подсказки и единый оверлей модалок
        'src/components/ChecklistTab.tsx',
        // plan plans/2026-10-30-mobile-workflow-ux.md (R5): новые компоненты
        // мобильного воркфлоу «4 этапа»
        'src/components/StageTabBar.tsx',
        'src/components/BottomSheet.tsx',
        'src/components/KebabMenu.tsx',
        'src/components/UnitChip.tsx',
        'src/components/FilterSheet.tsx',
        // подзадача 26 (аудит 29.10.2026): TripDetailPage декомпозирована —
        // презентационные компоненты вкладок/шапки + чистые производные
        'src/utils/tripDerived.ts',
        // k1687: мобильное меню похода — блок ручных позиций и секция «На весь поход»
        'src/components/TripMenuMobile.tsx',
        'src/components/TripSummaryPanel.tsx',
        'src/components/TripMealCard.tsx',
        'src/components/TripShoppingTab.tsx',
        'src/components/TripDayShoppingTab.tsx',
        'src/components/ExclusionCheckbox.tsx',
        'src/components/Modal.tsx',
        // plan plans/2026-10-31-ux-audit-cleanup-dedup.md (R5): новые компоненты
        // интеграций (п.2/п.3), AuthProvider (п.7), модель/компоненты этапа ④ (п.5),
        // единый загрузчик и модель печати (п.6), прогресс списка (п.8)
        'src/components/EmisSettingsTab.tsx',
        'src/components/CatalogImportTab.tsx',
        'src/components/AuthProvider.tsx',
        'src/components/ChecksModel.ts',
        'src/components/ChecksTable.tsx',
        'src/components/ChecksMobile.tsx',
        'src/components/WhoOwesBlock.tsx',
        'src/utils/tripLoader.ts',
        // 10.12.2026: стадия похода — per-trip ключ, приоритет URL, миграция
        // старого общего ключа (было: «Чеки» одного похода открывались в другом).
        'src/utils/tripStage.ts',
        'src/utils/printModel.ts',
        'src/api/mockTripProgress.ts',
        // plan plans/2026-10-31-ux-audit-navigation.md (R5): CTA «Далее» (п.2)
        // и единое пустое состояние этапов (п.3)
        'src/components/StageNextCta.tsx',
        'src/components/EmptyState.tsx',
        // navigation-п.5: sheet просмотра блюда из меню + резолв снепшота в каталог
        'src/components/RecipeViewSheet.tsx',
        'src/utils/recipeRef.ts',
        // plan plans/done/2026-10-31-ux-audit-visual-inspection.md (R5): плюрализация
        // подписей (п.1), единый маппинг field→RU-копи ошибок (п.2), контракт
        // поля даты (п.3, KB-32)
        'src/utils/text.ts',
        'src/utils/validationMessages.ts',
        'src/components/DatePicker.tsx',
        'src/utils/dateInput.ts',
        // того же плана п.13/п.14: иерархия оверлеев (Esc закрывает верхний) и
        // фокус-ловушка модалок/шитов (Tab-цикл, возврат фокуса, preventScroll)
        'src/utils/overlayStack.ts',
        'src/utils/focusTrap.ts',
        // BL-66 (аудит 02.11.2026): явный 404-маршрут — новая страница в зоне изменения
        'src/pages/NotFoundPage.tsx',
        // BL-41 (AU-13): сигнал 409 CONCURRENT_MODIFICATION и диалог «данные изменились»
        'src/api/conflictSignal.ts',
        'src/components/ConflictDialog.tsx',
        // BL-27 (V37): серверный факт количества чеклиста — новый api-модуль
        'src/api/checklistActual.ts',
        // k803 (08.12.2026): 24 legacy-исходника, у которых УЖЕ ≥80% lines — по
        // замеру `test:coverage` с ними в include. Раньше они не входили в гейт
        // (BL-34), хотя тесты их реально покрывают; теперь под perFile-порогом.
        // 9 исходников с <80% и 28 тестовых файлов — в coverage-include-legacy.txt
        // с процентом и причиной (правило R5: не гнаться за 100% legacy).
        'src/utils/preferences.ts',
        'src/api/mockRecipeRoutes.ts',
        'src/components/SyncSection.tsx',
        'src/utils/productImport.ts',
        'src/utils/apiError.ts',
        'src/components/datepicker/NativeInput.tsx',
        'src/api/mockCompositionEdits.ts',
        'src/api/mockProductRoutes.ts',
        'src/components/TripSyncBadge.tsx',
        'src/api/mockCompositionResponse.ts',
        'src/components/OfflineReadinessBanner.tsx',
        'src/api/mockCompositionPut.ts',
        'src/utils/resolutionView.ts',
        'src/api/mockResolution.ts',
        'src/utils/csv.ts',
        'src/utils/recipeCategories.ts',
        'src/api/mockCatalogHelpers.ts',
        'src/api/mockCatalogTypes.ts',
        'src/api/mockCompositionTypes.ts',
        'src/api/mockTripsPart2Types.ts',
        'src/api/recipeCategories.ts',
        'src/components/AppDock.tsx',
        'src/components/datepicker/types.ts',
        'src/components/HeaderIconButton.tsx',
        // Аудит k1017: новые исходники в src/utils|api|components обязаны быть в гейте.
        'src/utils/url.ts',
        'src/api/mockProductImport.ts',
        'src/api/mockProductImportTypes.ts',
        'src/api/mockRecipeImport.ts',
        'src/api/mockUserProfile.ts',
        'src/api/userProfile.ts',
        'src/components/ProductThumb.tsx',
        'src/components/RecipeThumbnail.tsx',
        'src/components/RecipeUrlImportModal.tsx',
        // k1718: единое правило счёта «сколько изменений ждёт отправки»
        // (баннер похода и экран синхронизации) — новое ядро, покрыто отдельно.
        'src/sync/pendingCount.ts',
        // k1668 (11.12.2026): замер всех исходников src/utils|api|components,
        // появившихся после k1017. Здесь остались ≥80% lines (или только что
        // покрытые тестами); <80% — в scripts/coverage-include-legacy.txt
        // с процентом и причиной.
        'src/utils/fileSize.ts',
        'src/utils/relativeDateTime.ts',
        'src/utils/itogModel.ts',
        'src/utils/mealOrder.ts',
        'src/utils/recipesMarketplace.ts',
        // k1693: адрес байтов картинки (ADR 17) и проверка http(s) в форме админа
        'src/utils/mediaUrl.ts',
        // k1693: mock-роут байтов картинки (/media/{id}) — те же формы, что у MediaController
        'src/api/mockMedia.ts',
        'src/utils/repeatGuard.ts',
        'src/api/amountOverrides.ts',
        'src/components/composition/CompositionTotals.tsx',
        'src/components/mobile/TripItogMobile.tsx',
        'src/components/mobile/TripSostavRow.tsx',
        'src/components/RecipeCookView.tsx',
        'src/components/recipes/DishCard.tsx',
        'src/components/recipes/DishGrid.tsx',
        // k2926: сердце-фильтр «только любимые» — общий контрол витрины и модалки
        'src/components/recipes/FavoriteFilterButton.tsx',
        'src/components/recipes/RecipeBasket.tsx',
        'src/components/recipes/RecipeCategoriesScreen.tsx',
        'src/components/recipes/RecipeCategoryArt.tsx',
        'src/components/recipes/RecipeCategoryScreen.tsx',
        'src/components/recipes/RecipeCategoryTile.tsx',
        'src/components/recipes/RecipeTargetSheet.tsx',
        'src/components/recipes/sendRecipesToMeal.ts',
        'src/components/recipes/useRecipeSelection.ts',
        'src/components/TripChecksWeb.tsx',
        // k1668 (12.12.2026): новые файлы витрины/категорий рецептов (k1692/k1736)
        // не были в гейте include. Порог perFile 80% проверяется прогоном coverage.
        'src/utils/recipesMarketView.ts',
        // k1813 (12.12.2026): errorHandler/errors/validation сняты с legacy-списка
        // coverage-include-legacy.txt и введены в гейт: тесты errors.test.ts,
        // validation.test.ts, errorHandler.test.ts довели каждый до 100% lines.
        'src/utils/errorHandler.ts',
        'src/utils/errors.ts',
        'src/utils/validation.ts',
        'src/components/recipes/MarketViewSwitch.tsx',
        'src/components/recipes/RecipeCategoryRail.tsx',
        'src/components/recipes/RecipeCategorySegment.tsx',
        'src/components/recipes/RecipesCategoriesLink.tsx',
        // k1687 (13.12.2026): исходники, выделенные при декомпозиции oversized-файлов
        // (R8) - это зона изменения, поэтому они под perFile-гейтом (BL-34 R5).
        'src/utils/plural.ts',
        'src/utils/tripKind.ts',
        'src/utils/tripStagingLocal.ts',
        'src/utils/weeklyMenu.ts',
        'src/utils/weeklyShopping.ts',
        'src/api/mockTripsMeals.ts',
        'src/api/mockTripsRoutes.ts',
        'src/components/home/HomeWeekPanel.tsx',
        'src/components/home/HomeWeekSection.tsx',
        'src/components/mealCompositionModel.ts',
        'src/components/productFormSave.ts',
        'src/components/productPriceFormat.ts',
        'src/components/recipeEditorModel.ts',
        // k2938 (14.12.2026): DnD меню похода — перестановки, подавление ложного
        // клика после жеста, общий pointer-хук, ручка и чип/поповер людей.
        'src/utils/menuDrag.ts',
        'src/utils/clickSuppression.ts',
        'src/hooks/useMenuDrag.ts',
        'src/components/DragGrip.tsx',
        'src/components/TripDayPeoplePopover.tsx',
      ],
    },
  },
});
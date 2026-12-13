/** k2213: правила зависимостей фронта поверх границ (components <- pages <- api). */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'циклы импортов запрещены',
      from: {},
      to: { circular: true },
    },
    {
      name: 'components-not-to-pages',
      severity: 'error',
      comment: 'components - нижний слой: страницы не импортируются из компонентов',
      from: { path: '^src/components' },
      to: { path: '^src/pages' },
    },
    {
      name: 'components-not-to-api',
      severity: 'error',
      comment: 'components не ходят в api напрямую: данные приходят пропами/через хуки',
      from: { path: '^src/components' },
      to: { path: '^src/api' },
    },
    // Глубокие относительные импорты (../../..) здесь не выразить: dependency-cruiser
    // матчит разрешённые пути, а не спецификатор. Это отдельный ESLint no-restricted-imports.
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.test\\.(ts|tsx)$' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};

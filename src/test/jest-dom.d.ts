/**
 * Типы matcher'ов jest-dom для Vitest.
 *
 * Зачем файл: `src/test/setup.ts` подключает рантайм (`import '@testing-library/jest-dom'`),
 * но `tsc` не видел его типов — матчеры `toBeInTheDocument`, `toHaveValue`,
 * `toContainElement`, `toBeEnabled` и т. п. не существовали для компилятора
 * (TS2339 в десятках тестов). Точка входа `@testing-library/jest-dom` объявляет
 * матчеры для namespace `jest` — для Vitest нужен отдельный entry
 * `@testing-library/jest-dom/vitest`, который расширяет `Assertion` из 'vitest'.
 *
 * Файл лежит в `src/**` и попадает в `include` корневого tsconfig.json,
 * поэтому типы видны во ВСЕХ тестах без правок в каждом из них.
 */
import '@testing-library/jest-dom/vitest';

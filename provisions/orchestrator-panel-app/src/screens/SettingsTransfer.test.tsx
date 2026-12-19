// @vitest-environment happy-dom
/* k5235 · перенос настроек: экспорт маскирует секреты, импорт строит план
   «ключ: было → станет», применяет или отменяет его, неизвестный ключ - ошибка
   у своей строки. Мок-транспорт поверх мока настроек: реестр §6.6 не дублируется. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SECRET_PLACEHOLDER, type MockSettingsSeed } from '../api/settings';
import {
  SECRET_SKIP_REASON,
  createMockSettingsTransferTransport,
  createSettingsTransferTools,
  parseTransferFile,
  transferFileContent,
} from '../api/settingsTransfer';
import { SettingsAll, SettingsTransfer } from './Settings';

afterEach(cleanup);

const SECRET = 'ghp_test_secret_123';

interface Download {
  name: string;
  content: string;
}

function setup(seed: MockSettingsSeed = {}) {
  const transport = createMockSettingsTransferTransport(seed);
  const tools = createSettingsTransferTools(transport);
  const downloads: Download[] = [];
  render(<SettingsTransfer tools={tools} download={(name, content) => downloads.push({ name, content })} />);
  return { transport, tools, downloads };
}

/** Выбор файла в скрытом input: пользователь делает это через «Импорт». */
function chooseFile(content: string, name = 'settings.json'): void {
  const file = new File([content], name, { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('Файл настроек для импорта'), { target: { files: [file] } });
}

async function openPlan(content: string): Promise<HTMLElement> {
  chooseFile(content);
  return screen.findByRole('dialog', { name: 'Импорт настроек' });
}

describe('перенос настроек: контракт и мок-транспорт', () => {
  it('export отдаёт секрет заглушкой и не пускает открытое значение в файл', async () => {
    const transport = createMockSettingsTransferTransport({ secrets: { 'git.token': SECRET } });
    const tools = createSettingsTransferTools(transport);

    const entries = await tools.exportSettings();

    expect(entries.find((entry) => entry.key === 'git.token')?.value).toBe(SECRET_PLACEHOLDER);
    expect(entries.map((entry) => entry.key)).toEqual([...entries.map((entry) => entry.key)].sort());
    const file = transferFileContent(entries);
    expect(file).toContain('"git.token": "<secret>"');
    expect(file).not.toContain(SECRET);
    expect(transport.calls().map((call) => call.name)).toEqual(['settings_export']);
  });

  it('import по умолчанию строит план и ничего не пишет', async () => {
    const transport = createMockSettingsTransferTransport();
    const tools = createSettingsTransferTools(transport);

    const plan = await tools.importSettings([{ key: 'review.wipLimit', value: 5 }]);

    expect(plan).toEqual({ applied: [{ key: 'review.wipLimit', old: 3, new: 5 }], skipped: [], unchanged: [] });
    expect(transport.value('review.wipLimit')).toBe(3);
  });

  it('import с dryRun=false применяет план и совпавшие ключи не трогает', async () => {
    const transport = createMockSettingsTransferTransport();
    const tools = createSettingsTransferTools(transport);

    const result = await tools.importSettings(
      [{ key: 'review.wipLimit', value: 5 }, { key: 'board.intakeOpen', value: true }],
      { dryRun: false },
    );

    expect(result.applied.map((change) => change.key)).toEqual(['review.wipLimit']);
    expect(result.unchanged).toEqual(['board.intakeOpen']);
    expect(transport.value('review.wipLimit')).toBe(5);
    expect(transport.value('board.intakeOpen')).toBe(true);
  });

  it('секрет-заглушка пропускается: значение не переносится', async () => {
    const transport = createMockSettingsTransferTransport({ secrets: { 'git.token': SECRET } });
    const tools = createSettingsTransferTools(transport);

    const result = await tools.importSettings([{ key: 'git.token', value: SECRET_PLACEHOLDER }], { dryRun: false });

    expect(result.skipped).toEqual([{ key: 'git.token', reason: SECRET_SKIP_REASON }]);
    expect(transport.value('git.token')).toBe(SECRET);
  });

  it('неизвестный ключ - ошибка контракта с полем строки', async () => {
    const tools = createSettingsTransferTools(createMockSettingsTransferTransport());

    await expect(tools.importSettings([{ key: 'nope.key', value: 1 }])).rejects.toMatchObject({
      code: 'validation',
      details: { field: 'nope.key' },
    });
  });

  it('parseTransferFile принимает объект «ключ → значение» и отвергает мусор', () => {
    expect(parseTransferFile('{"b": 2, "a": 1}')).toEqual([{ key: 'a', value: 1 }, { key: 'b', value: 2 }]);
    expect(() => parseTransferFile('[]')).toThrow(/объект «ключ → значение»/);
    expect(() => parseTransferFile('{')).toThrow(/Файл не JSON/);
  });
});

describe('перенос настроек: секция S7', () => {
  it('«Экспорт» скачивает JSON с маской секрета', async () => {
    const { downloads } = setup({ secrets: { 'git.token': SECRET } });

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт' }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].name).toBe('orchestrator-settings.json');
    expect(downloads[0].content).toContain('"git.token": "<secret>"');
    expect(downloads[0].content).not.toContain(SECRET);
    expect(await screen.findByText(/Экспорт: \d+ ключей, секретов замаскировано: 1/)).toBeTruthy();
  });

  it('«Импорт»: файл → план «ключ: было → станет» → «Применить» пишет значения', async () => {
    const { transport } = setup();

    const dialog = await openPlan(JSON.stringify({ 'review.wipLimit': 5 }));

    const row = dialog.querySelector('[data-transfer-key="review.wipLimit"]') as HTMLElement;
    expect(within(row).getByText('review.wipLimit')).toBeTruthy();
    expect(row.querySelector('.st-transfer-values')?.textContent).toBe('3→5');
    expect(transport.value('review.wipLimit')).toBe(3);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Применить' }));

    await waitFor(() => expect(transport.value('review.wipLimit')).toBe(5));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText(/Импорт: применено 1/)).toBeTruthy();
  });

  it('«Отмена» закрывает план и ничего не пишет', async () => {
    const { transport } = setup();

    const dialog = await openPlan(JSON.stringify({ 'review.wipLimit': 5 }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(transport.value('review.wipLimit')).toBe(3);
    expect(transport.calls().filter((call) => call.name === 'settings_import')).toHaveLength(1);
  });

  it('неизвестный ключ - ошибка у строки, «Применить» недоступен', async () => {
    setup();

    const dialog = await openPlan(JSON.stringify({ 'nope.key': 1 }));

    const row = dialog.querySelector('[data-transfer-key="nope.key"]') as HTMLElement;
    expect(within(row).getByRole('alert').textContent).toContain('не найден в реестре §6.6');
    expect(within(dialog).getByRole('button', { name: 'Применить' }).hasAttribute('disabled')).toBe(true);
  });

  it('секрет из файла в плане помечен «не меняется»', async () => {
    setup();

    const dialog = await openPlan(JSON.stringify({ 'git.token': SECRET_PLACEHOLDER }));

    expect(within(dialog).getByText(SECRET_SKIP_REASON)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Применить' }).hasAttribute('disabled')).toBe(true);
  });

  it('битый JSON - ошибка в секции, модалки нет', async () => {
    setup();

    chooseFile('{');

    expect(await screen.findByText(/Файл не JSON/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('секция переноса стоит рядом с реестром «Все настройки»', async () => {
    render(<SettingsAll />);

    expect(await screen.findByLabelText('Все настройки')).toBeTruthy();
    expect(screen.getByLabelText('Перенос настроек')).toBeTruthy();
    expect(screen.getByLabelText('Файл настроек для импорта')).toBeTruthy();
  });
});

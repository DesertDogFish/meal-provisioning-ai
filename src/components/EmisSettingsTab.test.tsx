/**
 * k786: покрытие EmisSettingsTab до per-file 80% строк.
 * Компонент презентационный (props-driven): проверяем все ветки статуса провайдера,
 * кнопки подключения/синка/отключения, ручную загрузку файла и подсказку о формате.
 */
/// <reference types="vitest/globals" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { RefObject } from 'react';

import { EmisSettingsTab, formatFileSize, type EmisSettingsTabProps, type IntegrationInfo } from './EmisSettingsTab';

const fileInputRef = () =>
  ({ current: { click: vi.fn() } } as unknown as RefObject<HTMLInputElement | null>);

const integration = (over: Partial<IntegrationInfo> = {}): IntegrationInfo => ({
  id: 1,
  provider: 'ROSSTAT',
  status: 'CONNECTED',
  baseUrl: 'https://www.fedstat.ru',
  lastConnectedAt: null,
  lastSyncAt: null,
  errorMessage: null,
  ...over,
});

function renderTab(over: Partial<EmisSettingsTabProps> = {}) {
  const props: EmisSettingsTabProps = {
    rosstatIntegration: undefined,
    loading: false,
    syncing: false,
    uploading: false,
    hasRunningSync: false,
    selectedFile: null,
    fileError: null,
    fileInputRef: fileInputRef(),
    maxUploadLabel: '96 МБ',
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onSyncPrices: vi.fn(),
    onFileChange: vi.fn(),
    onUpload: vi.fn(),
    onClearFile: vi.fn(),
    ...over,
  };
  const utils = render(
    <MemoryRouter>
      <EmisSettingsTab {...props} />
    </MemoryRouter>,
  );
  return { ...utils, props };
}

describe('EmisSettingsTab — статус провайдера (k786)', () => {
  it('нет интеграции: «Не подключено» и кнопка «Подключить»', () => {
    const { props } = renderTab();
    expect(screen.getByText('Не подключено')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Подключить интеграцию'));
    expect(props.onConnect).toHaveBeenCalledTimes(1);
  });

  it('CONNECTED: «Подключено», кнопки синка и отключения вызывают обработчики', () => {
    const { props } = renderTab({ rosstatIntegration: integration() });
    expect(screen.getByText('Подключено')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Синхронизировать цены'));
    fireEvent.click(screen.getByLabelText('Отключить интеграцию'));
    expect(props.onSyncPrices).toHaveBeenCalledTimes(1);
    expect(props.onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Подключить интеграцию')).not.toBeInTheDocument();
  });

  it('ERROR: «Ошибка», текст ошибки и кнопка подключения вместо синка', () => {
    renderTab({
      rosstatIntegration: integration({ status: 'ERROR', errorMessage: 'анти-бот 403' }),
    });
    expect(screen.getByText('Ошибка')).toBeInTheDocument();
    expect(screen.getByText(/Ошибка: анти-бот 403/)).toBeInTheDocument();
    expect(screen.getByLabelText('Подключить интеграцию')).toBeInTheDocument();
  });

  it('неизвестный статус трактуется как «Отключено»', () => {
    renderTab({ rosstatIntegration: integration({ status: 'DISCONNECTED' }) });
    expect(screen.getByText('Отключено')).toBeInTheDocument();
  });

  it('даты подключения и синка печатаются по-русски', () => {
    renderTab({
      rosstatIntegration: integration({
        lastConnectedAt: '2026-11-03T10:00:00Z',
        lastSyncAt: '2026-12-01T09:30:00Z',
      }),
    });
    expect(screen.getByText(/Последнее подключение:/)).toBeInTheDocument();
    expect(screen.getByText(/Последняя синхронизация:/)).toBeInTheDocument();
  });

  it('синк идёт: кнопка в состоянии «Синхронизация...» и заблокирована', () => {
    renderTab({ rosstatIntegration: integration(), syncing: true });
    const sync = screen.getByLabelText('Синхронизировать цены');
    expect(sync).toBeDisabled();
    expect(screen.getByText('Синхронизация...')).toBeInTheDocument();
  });

  it('есть RUNNING-синк в журнале: кнопка тоже заблокирована', () => {
    renderTab({ rosstatIntegration: integration(), hasRunningSync: true });
    expect(screen.getByLabelText('Синхронизировать цены')).toBeDisabled();
    expect(screen.getByText('Синхронизация...')).toBeInTheDocument();
  });

  it('loading блокирует кнопки подключения/отключения', () => {
    renderTab({ rosstatIntegration: integration({ status: 'ERROR' }), loading: true });
    expect(screen.getByLabelText('Подключить интеграцию')).toBeDisabled();
  });
});

describe('EmisSettingsTab — ручная загрузка выгрузки (k786)', () => {
  it('«Выбрать файл» открывает скрытый input через ref', () => {
    renderTab();
    // React сам кладёт DOM-узел в ref, поэтому шпиона ставим на живой input
    const input = screen.getByTestId('emis-file-input');
    const clickSpy = vi.spyOn(input as HTMLInputElement, 'click');
    fireEvent.click(screen.getByLabelText('Выбрать файл выгрузки'));
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('выбор файла вызывает onFileChange', () => {
    const { props } = renderTab();
    const input = screen.getByTestId('emis-file-input');
    fireEvent.change(input, { target: { files: [new File(['<xml/>'], 'data.xml')] } });
    expect(props.onFileChange).toHaveBeenCalledTimes(1);
  });

  it('выбранный файл показывается чипом с размером, «Убрать» вызывает onClearFile', () => {
    const { props } = renderTab({ selectedFile: new File(['x'.repeat(2048)], 'dump.xml') });
    expect(screen.getByText(/dump\.xml · 2 КБ/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Убрать выбранный файл'));
    expect(props.onClearFile).toHaveBeenCalledTimes(1);
  });

  it('без файла кнопка «Прогрузить» заблокирована', () => {
    renderTab();
    expect(screen.getByLabelText('Прогрузить выгрузку ЕМИСС')).toBeDisabled();
  });

  it('отправка идёт: «Загрузка…» и блокировки', () => {
    renderTab({ selectedFile: new File(['x'], 'dump.xml'), uploading: true });
    expect(screen.getByText('Загрузка…')).toBeInTheDocument();
    expect(screen.getByLabelText('Прогрузить выгрузку ЕМИСС')).toBeDisabled();
    expect(screen.getByLabelText('Выбрать файл выгрузки')).toBeDisabled();
  });

  it('ошибка файла печатается, подсказка содержит предел загрузки', () => {
    renderTab({ fileError: 'Файл больше 96 МБ', maxUploadLabel: '96 МБ' });
    expect(screen.getByText('Файл больше 96 МБ')).toBeInTheDocument();
    expect(screen.getByTestId('emis-upload-hint')).toHaveTextContent('до 96 МБ');
  });

  it('ссылка на «Продукты» ведёт на /products', () => {
    renderTab();
    expect(screen.getByTestId('link-products').getAttribute('href')).toBe('/products');
  });
});

describe('formatFileSize — границы (k786)', () => {
  it('байты/КБ/МБ и ровно 1024', () => {
    expect(formatFileSize(0)).toBe('0 Б');
    expect(formatFileSize(1024)).toBe('1 КБ');
    expect(formatFileSize(1024 * 1024)).toBe('1,0 МБ');
  });
});

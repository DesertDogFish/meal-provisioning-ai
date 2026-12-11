/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { apiBaseUrl, mediaUrl, nonHttpUrl } from './mediaUrl';

describe('mediaUrl (k1693, ADR 17)', () => {
  it('собирает адрес публичного эндпоинта байтов от базы API', () => {
    // База — из окружения проекта (VITE_API_URL=/api/v1): адрес относительный,
    // поэтому картинка идёт через тот же прокси, что и запросы API.
    expect(apiBaseUrl()).toBe('/api/v1');
    expect(mediaUrl(7)).toBe('/api/v1/media/7');
    expect(mediaUrl('12')).toBe('/api/v1/media/12');
  });
  it('нет картинки — null, а не битый запрос', () => {
    expect(mediaUrl(null)).toBeNull();
    expect(mediaUrl(undefined)).toBeNull();
    expect(mediaUrl(0)).toBeNull();
    expect(mediaUrl(-3)).toBeNull();
    expect(mediaUrl(1.5)).toBeNull();
    expect(mediaUrl('abc')).toBeNull();
  });
});

describe('nonHttpUrl (k1693)', () => {
  it('пустая строка — не ошибка (картинки просто нет)', () => {
    expect(nonHttpUrl('')).toBe(false);
    expect(nonHttpUrl('   ')).toBe(false);
  });
  it('http/https — валидные', () => {
    expect(nonHttpUrl('http://cdn.example.com/a.png')).toBe(false);
    expect(nonHttpUrl('https://cdn.example.com/a.png')).toBe(false);
  });
  it('прочие схемы и мусор — ошибка формы', () => {
    expect(nonHttpUrl('ftp://cdn.example.com/a.png')).toBe(true);
    expect(nonHttpUrl('data:image/png;base64,AAAA')).toBe(true);
    expect(nonHttpUrl('javascript:alert(1)')).toBe(true);
    expect(nonHttpUrl('cdn.example.com/a.png')).toBe(true);
  });
});

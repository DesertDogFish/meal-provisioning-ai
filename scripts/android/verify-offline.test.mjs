import test from 'node:test';
import assert from 'node:assert/strict';

import { findPutOk, isChecklistPutRequest, isChecklistPutResponse } from './verify-offline-helpers.mjs';

test('PUT /checklist-bought распознаётся как отправка', () => {
  assert.equal(isChecklistPutRequest('http://x/api/v1/trips/37/checklist-bought', 'PUT'), true);
});

test('GET /checklist-bought не считается отправкой PUT', () => {
  assert.equal(isChecklistPutRequest('http://x/api/v1/trips/37/checklist-bought', 'GET'), false);
});

test('посторонний URL не считается', () => {
  assert.equal(isChecklistPutRequest('http://x/api/v1/trips/37/menu', 'PUT'), false);
});

test('OPTIONS-предполёт не считается ответом PUT', () => {
  assert.equal(isChecklistPutResponse('http://x/api/v1/trips/37/checklist-bought', 'OPTIONS'), false);
});

test('ответ на PUT распознаётся', () => {
  assert.equal(isChecklistPutResponse('http://x/api/v1/trips/37/checklist-bought', 'PUT'), true);
});

test('2xx ответ находится среди событий', () => {
  assert.equal(findPutOk([{ phase: 'put-sent' }, { phase: 'put-response', status: 200 }])?.status, 200);
});

test('не-2xx ответ не считается успехом', () => {
  assert.equal(findPutOk([{ phase: 'put-response', status: 500 }]), null);
});

test('пустой список событий не даёт успеха', () => {
  assert.equal(findPutOk([]), null);
});

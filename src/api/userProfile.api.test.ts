import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiMock = vi.hoisted(() => ({ patch: vi.fn(), post: vi.fn() }));
vi.mock('./client', () => ({ api: apiMock }));

import { updateProfile, changePassword } from './userProfile';

beforeEach(() => {
  apiMock.patch.mockReset();
  apiMock.post.mockReset();
});

describe('userProfile API (k934)', () => {
  it('updateProfile: PATCH /users/me только с переданными полями', async () => {
    const profile = { id: 1, email: 'a@b.c', firstName: 'Пётр', lastName: 'Иванов', role: 'USER' };
    apiMock.patch.mockResolvedValue(profile);
    await expect(updateProfile({ firstName: 'Пётр' })).resolves.toEqual(profile);
    expect(apiMock.patch).toHaveBeenCalledWith('/users/me', { firstName: 'Пётр' });
  });

  it('changePassword: POST /users/me/password', async () => {
    apiMock.post.mockResolvedValue(undefined);
    await changePassword('old-pass', 'new-pass');
    expect(apiMock.post).toHaveBeenCalledWith('/users/me/password', {
      currentPassword: 'old-pass',
      newPassword: 'new-pass',
    });
  });

  it('changePassword: ошибку api пробрасывает наверх', async () => {
    apiMock.post.mockRejectedValue(new Error('401'));
    await expect(changePassword('bad', 'new-pass')).rejects.toThrow('401');
  });
});

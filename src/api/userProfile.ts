import { api } from './client';

export interface UserProfile {
  id: string | number;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

/** k934: PATCH /users/me — переданные поля, остальные не трогаем (null = не менять). */
export async function updateProfile(data: { firstName?: string; lastName?: string }): Promise<UserProfile> {
  return api.patch<UserProfile>('/users/me', data);
}

/** k934: POST /users/me/password — 204 при успехе, 401 при неверном текущем. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api.post('/users/me/password', { currentPassword, newPassword });
}

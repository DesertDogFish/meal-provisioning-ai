import { users } from './mockState';

function currentUser() {
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('accessToken') || '') : '';
  const m = token.match(/mock-access-token-(\d+)$/);
  return (m && users.find(u => u.id === m[1])) || users[0];
}

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}'’\- ]{1,99}$/u;

/** k934: паритет backend UserProfileService/UserProfileController. */
export function handleUserProfile(method: string, path: string, body?: unknown): unknown {
  const payload = body as { firstName?: unknown; lastName?: unknown; currentPassword?: unknown; newPassword?: unknown } | undefined;
  if (path === '/users/me' && method === 'PATCH') {
    const user = currentUser();
    const firstName = payload?.firstName;
    const lastName = payload?.lastName;
    if (firstName == null && lastName == null) {
      throw { status: 400, title: 'Validation Error', detail: 'VALIDATION_ERROR: нечего обновлять — передайте firstName и/или lastName' };
    }
    const fieldErrors: Array<{ field: string; message: string }> = [];
    for (const [field, value] of [['firstName', firstName], ['lastName', lastName]] as const) {
      if (value == null) continue;
      if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 100) {
        fieldErrors.push({ field, message: 'size must be between 2 and 100' });
      } else if (!NAME_RE.test(value.trim())) {
        fieldErrors.push({ field, message: 'допустимы буквы, пробел, дефис и апостроф' });
      }
    }
    if (fieldErrors.length > 0) {
      throw { status: 400, title: 'Validation Error', detail: 'Validation failed', errors: fieldErrors };
    }
    if (firstName != null) user.firstName = String(firstName).trim();
    if (lastName != null) user.lastName = String(lastName).trim();
    return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role };
  }

  if (path === '/users/me/password' && method === 'POST') {
    const user = currentUser();
    const currentPassword = String(payload?.currentPassword ?? '');
    const newPassword = String(payload?.newPassword ?? '');
    if (newPassword.length < 8 || newPassword.length > 100) {
      throw { status: 400, title: 'Validation Error', detail: 'Validation failed', errors: [{ field: 'newPassword', message: 'size must be between 8 and 100 characters' }] };
    }
    if (currentPassword !== user.password) {
      throw { status: 401, title: 'Unauthorized', detail: 'Invalid current password' };
    }
    if (newPassword === currentPassword) {
      throw { status: 400, title: 'Validation Error', detail: 'VALIDATION_ERROR: новый пароль совпадает с текущим' };
    }
    user.password = newPassword;
    return undefined;
  }

  throw { status: 404, message: 'Not found', detail: `User route ${path} not implemented` };
}

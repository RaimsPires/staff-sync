import { AppError } from '@/data';
import { ApiError } from '@/data/http/client';

/** Translation key for a failed sign-in request. Only a real validation failure blames the identifier. */
export function errorKey(e: unknown): string {
  if (e instanceof AppError) {
    if (e.code === 'PASSWORD_REQUIRED') return 'auth.passwordRequired';
    if (e.code === 'INVALID_CREDENTIALS') return 'auth.wrongPassword';
    if (e.code === 'ACCOUNT_LOCKED') return 'auth.accountLocked';
    if (e.code === 'ACCOUNT_NOT_FOUND') return 'auth.notInvitedBody';
    if (e.code === 'ACCOUNT_DISABLED') return 'auth.deactivatedBody';
    if (e.code === 'VALIDATION') return 'auth.identifierInvalid';
  }
  if (e instanceof ApiError && (e.isNetwork || e.status >= 500)) return 'auth.networkError';
  return 'common.genericError';
}

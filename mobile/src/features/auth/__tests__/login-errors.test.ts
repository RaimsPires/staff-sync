import { ApiError } from '@/data/http/client';
import { AppError } from '@/data';

import { errorKey } from '../login-errors';

describe('sign-in error mapping', () => {
  it('says the network is the problem when the request could not reach the server', () => {
    expect(errorKey(new ApiError(0, 'NETWORK', 'Network request failed'))).toBe('auth.networkError');
  });

  it('treats a server error as a connection problem, not as a bad identifier', () => {
    expect(errorKey(new ApiError(503, 'UNKNOWN', 'Service Unavailable'))).toBe('auth.networkError');
  });

  it('keeps the identifier message for a real validation failure', () => {
    expect(errorKey(new AppError('VALIDATION'))).toBe('auth.identifierInvalid');
  });

  it('keeps the specific password and account messages', () => {
    expect(errorKey(new AppError('INVALID_CREDENTIALS'))).toBe('auth.wrongPassword');
    expect(errorKey(new AppError('ACCOUNT_LOCKED'))).toBe('auth.accountLocked');
  });

  it('falls back to the generic error for anything unknown', () => {
    expect(errorKey(new Error('boom'))).toBe('common.genericError');
  });
});

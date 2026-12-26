import { AppError } from '../../repositories/types';
import { ApiError, toAppError } from '../client';

describe('toAppError', () => {
  it('turns known API codes into domain errors, including UNSCHEDULED for proxy checks', () => {
    const e = toAppError(new ApiError(422, 'UNSCHEDULED', 'not scheduled'));
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('UNSCHEDULED');
  });

  it('knows a refused mock location, so a queued proxy check is dropped instead of retried forever', () => {
    const e = toAppError(new ApiError(422, 'MOCK_LOCATION_BLOCKED', 'fake location'));
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('MOCK_LOCATION_BLOCKED');
  });

  it('leaves unknown codes as API errors', () => {
    const e = new ApiError(500, 'BOOM', 'x');
    expect(toAppError(e)).toBe(e);
  });
});

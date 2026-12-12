import { freshFix, type Fix } from '../fresh-fix';

const NOW = new Date('2026-12-12T09:10:00Z').getTime();
const fix = (ageS: number): Fix => ({ lat: 1, lng: 2, accuracyM: 5, mocked: false, capturedAt: new Date(NOW - ageS * 1000) });

describe('freshFix', () => {
  it('keeps a fix that was just taken', async () => {
    const capture = jest.fn();
    const current = fix(20);
    await expect(freshFix(current, capture, NOW)).resolves.toBe(current);
    expect(capture).not.toHaveBeenCalled();
  });

  it('takes a new fix when the screen stayed open for minutes', async () => {
    const next = fix(0);
    await expect(freshFix(fix(400), async () => next, NOW)).resolves.toBe(next);
  });

  it('keeps the old fix when a new one cannot be taken', async () => {
    const current = fix(400);
    await expect(freshFix(current, async () => Promise.reject(new Error('no gps')), NOW)).resolves.toBe(current);
  });
});

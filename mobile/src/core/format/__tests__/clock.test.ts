import { formatClock } from '..';

describe('formatClock', () => {
  it('turns an ISO timestamp into HH:mm without the T or Z', () => {
    const out = formatClock('2026-10-23T11:52:30Z');
    expect(out).toMatch(/^\d{2}:\d{2}$/);
    expect(out).not.toMatch(/[TZ]/);
  });
  it('leaves an HH:mm value alone', () => {
    expect(formatClock('08:04')).toBe('08:04');
  });
});

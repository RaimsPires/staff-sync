import { allowSimulatedLocation } from '../e2e';

describe('allowSimulatedLocation (dev-only e2e escape hatch)', () => {
  it('is on only in a development build with the flag set to 1', () => {
    expect(allowSimulatedLocation(true, '1')).toBe(true);
  });
  it('is never on in a release build, whatever the flag', () => {
    expect(allowSimulatedLocation(false, '1')).toBe(false);
    expect(allowSimulatedLocation(false, undefined)).toBe(false);
  });
  it('is off in a development build without the flag, or with any other value', () => {
    expect(allowSimulatedLocation(true, undefined)).toBe(false);
    expect(allowSimulatedLocation(true, '')).toBe(false);
    expect(allowSimulatedLocation(true, '0')).toBe(false);
    expect(allowSimulatedLocation(true, 'true')).toBe(false);
  });
  it('is off by default in the test run (no flag in the environment)', () => {
    expect(process.env.EXPO_PUBLIC_E2E_ALLOW_SIMULATED_LOCATION).toBeUndefined();
    expect(allowSimulatedLocation()).toBe(false);
  });
});

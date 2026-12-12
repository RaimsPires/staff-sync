import * as Location from 'expo-location';

import { captureFix } from '../use-site-proximity';

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('expo-location/next', () => ({ Location: {}, RequestPermissionsAccuracyOption: {} }));

const position = jest.mocked(Location.getCurrentPositionAsync);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('gives up when the GPS never answers, so the check-in does not wait forever', async () => {
  position.mockReturnValue(new Promise(() => {}));
  const outcome = jest.fn();
  void captureFix().then(outcome, outcome);
  await jest.advanceTimersByTimeAsync(20_000);
  expect(outcome).toHaveBeenCalledWith(new Error('LOCATION_TIMEOUT'));
});

it('returns a fix that arrives in time and leaves no timer behind', async () => {
  position.mockResolvedValue({ coords: { latitude: 4.05, longitude: 9.7, accuracy: 5 }, timestamp: 1000 } as Location.LocationObject);
  await expect(captureFix()).resolves.toMatchObject({ lat: 4.05, lng: 9.7, accuracyM: 5 });
  expect(jest.getTimerCount()).toBe(0);
});

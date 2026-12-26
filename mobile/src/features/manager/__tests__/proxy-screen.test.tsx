import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import '@/core/i18n';
import { captureFix } from '@/core/location/use-site-proximity';
import { repos } from '@/data';

import { ProxyScreen } from '../proxy-screen';

const mockToast = jest.fn();
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useLocalSearchParams: () => ({ employeeId: 'e1', siteId: 's1' }) }));
jest.mock('expo-image-picker', () => ({ CameraType: { front: 'front' }, launchCameraAsync: async () => ({ canceled: false, assets: [{ uri: 'file://p.jpg' }] }) }));
const mockEnqueue = jest.fn();
jest.mock('@/data/offline-queue', () => ({ useOfflineQueue: (select: (s: object) => unknown) => select({ enqueueProxy: mockEnqueue }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
jest.mock('@/core/location/use-site-proximity', () => ({ captureFix: jest.fn() }));
jest.mock('@/core/network/use-online', () => ({ useOnline: () => false }));
jest.mock('@/features/attendance/check-flow/camera-steps', () => ({ QrStep: () => null }));
jest.mock('@/ui', () => ({ ...jest.requireActual('@/ui'), useToast: () => ({ show: mockToast }) }));
jest.mock('@/data', () => ({
  AppError: jest.requireActual('@/data/repositories/types').AppError,
  repos: { schedule: { getToday: jest.fn() }, manager: { proxyCheck: jest.fn() } },
}));
jest.mock('../queries', () => ({
  useManagerSites: () => ({ siteId: 's1' }),
  useRoster: () => ({ data: [{ employeeId: 'e1', name: 'Ada Eze', status: 'absent', scheduled: {} }] }),
}));

const site = { id: 's1', name: 'Depot', geofence: { kind: 'circle', center: { lat: 4, lng: 9 }, radiusM: 100 }, requires: [] as string[], allowOffline: true };
const inside = { lat: 4, lng: 9, accuracyM: 5, mocked: false, capturedAt: new Date() };
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
beforeEach(() => {
  client.clear();
  jest.clearAllMocks();
});

/** Walks the wizard from verification to the confirm step, offline with a photo. */
async function toConfirm() {
  await render(
    <QueryClientProvider client={client}>
      <ProxyScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: "Take employee's photo" }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));
}

it('says it could not get a position rather than claiming the manager is outside the site', async () => {
  jest.mocked(repos.schedule.getToday).mockResolvedValue([{ site }] as never);
  jest.mocked(captureFix).mockRejectedValue(new Error('no fix'));
  await toConfirm();
  expect(await screen.findByText(/Could not get your position/)).toBeTruthy();
  expect(screen.queryByText(/outside/i)).toBeNull();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  jest.mocked(captureFix).mockResolvedValue(inside);
  await fireEvent.press(screen.getByRole('button', { name: 'Check location again' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled());
});

it('does not queue a check at a site that does not allow offline ones', async () => {
  jest.mocked(repos.schedule.getToday).mockResolvedValue([{ site: { ...site, allowOffline: false } }] as never);
  jest.mocked(captureFix).mockResolvedValue(inside);
  await toConfirm();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled());
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm check-in' }));
  expect(mockToast).toHaveBeenCalledWith('This site needs a connection. Try again when you are online.');
  expect(mockEnqueue).not.toHaveBeenCalled();
});

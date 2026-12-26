import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { captureFix } from '@/core/location/use-site-proximity';
import { AppError, repos } from '@/data';
import { toIsoDate, type Assignment } from '@/domain';

import { useCheckFlow } from '../use-check-flow';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
jest.mock('@/core/location/use-site-proximity', () => ({ captureFix: jest.fn() }));
let mockOnline = false;
jest.mock('@/core/network/use-online', () => ({ useOnline: () => mockOnline }));
jest.mock('@/data', () => ({
  AppError: jest.requireActual('@/data/repositories/types').AppError,
  repos: { profile: { isDeviceRegistered: jest.fn() }, schedule: { getToday: jest.fn() }, attendance: { checkIn: jest.fn() } },
}));

const assignment = {
  id: 'a1',
  date: toIsoDate(new Date()),
  start: '08:00',
  end: '17:00',
  graceMin: 5,
  earlyLeaveTolMin: 5,
  site: { id: 's1', name: 'Depot', geofence: { kind: 'circle', center: { lat: 4, lng: 9 }, radiusM: 100 }, requires: [], minAccuracyM: 50, allowOffline: true },
} as unknown as Assignment;

const client = new QueryClient();
const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

beforeEach(() => {
  mockOnline = false;
  jest.mocked(captureFix).mockResolvedValue({ lat: 4, lng: 9, accuracyM: 5, mocked: false, capturedAt: new Date() });
  jest.mocked(repos.profile.isDeviceRegistered).mockRejectedValue(new Error('offline'));
  jest.mocked(repos.schedule.getToday).mockRejectedValue(new Error('offline'));
});

it('reaches confirm offline, where the server cannot be asked about the device or other sites', async () => {
  const { result } = await renderHook(() => useCheckFlow(assignment, 'check_in'), { wrapper });
  await waitFor(() => expect(result.current.step.name).toBe('confirm'));
});

it('refuses offline where the site does not allow it', async () => {
  const strict = { ...assignment, site: { ...assignment.site, allowOffline: false } };
  const { result } = await renderHook(() => useCheckFlow(strict, 'check_in'), { wrapper });
  await waitFor(() => expect(result.current.step.name).toBe('offline_blocked'));
});

it('shows "not scheduled" when the server answers that there is no shift, and can check in anyway', async () => {
  mockOnline = true;
  jest.mocked(repos.profile.isDeviceRegistered).mockResolvedValue(true);
  jest.mocked(repos.schedule.getToday).mockResolvedValue([]);
  jest.mocked(repos.attendance.checkIn).mockRejectedValueOnce(new AppError('UNSCHEDULED'));
  const { result } = await renderHook(() => useCheckFlow(assignment, 'check_in'), { wrapper });
  await waitFor(() => expect(result.current.step.name).toBe('confirm'));
  await act(async () => result.current.confirm());
  await waitFor(() => expect(result.current.step.name).toBe('not_scheduled'));
  await act(async () => result.current.acknowledge());
  expect(result.current.step.name).toBe('confirm');
});

import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import '@/core/i18n';

import { RosterScreen } from '../roster-screen';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }), router: { push: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@/core/network/use-online', () => ({ useOnline: () => true }));
jest.mock('@/data', () => ({ repos: {} }));
jest.mock('@/data/offline-queue', () => ({
  selectPending: () => 0,
  useOfflineQueue: (select: (s: unknown) => unknown) => select({ notes: [], proxies: [], enqueueNote: jest.fn() }),
}));
jest.mock('@/ui/toast', () => ({ useToast: () => ({ show: jest.fn() }) }));
jest.mock('../queries', () => ({
  useManagerSites: () => ({ sites: [{ id: 's1', name: 'Head office' }], siteId: 's1' }),
  useRoster: () => ({
    data: [{ employeeId: 'e1', name: 'Joseph', scheduled: { start: '08:00', end: '17:00' }, checkInAt: '2026-12-11T16:43:45.249916Z', status: 'late', hasSmartphone: true, phone: '1' }],
    dataUpdatedAt: 0,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));

async function show() {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <RosterScreen />
    </QueryClientProvider>,
  );
}

describe('RosterScreen', () => {
  it('shows the check-in time as a clock time, not the raw timestamp', async () => {
    await show();
    expect(screen.getByText(/^In \d{2}:\d{2}$/)).toBeTruthy();
    expect(screen.queryByText(/2026-12-11T/)).toBeNull();
  });

  it('gives the "+" button its own accessible name', async () => {
    await show();
    expect(screen.getByRole('button', { name: 'Check in an employee' })).toBeTruthy();
  });
});

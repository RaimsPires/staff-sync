import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { repos } from '@/data';

import { LeaveScreen } from '../leave-screen';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }), router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true } }));
jest.mock('@/data', () => ({ repos: { leave: { getTypes: jest.fn(), getBalances: jest.fn(), list: jest.fn() } } }));

const thisYear = new Date().getFullYear();
const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.clear()));

async function show(next: { remaining: number; used: number; pending: number }) {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([{ id: 'annual', name: { en: 'Annual', fr: 'Annuel' }, allowsHalfDay: true, requiresAttachment: false, minNoticeDays: 0, yearlyAllowance: 20 }]);
  leave.list.mockResolvedValue([]);
  leave.getBalances.mockImplementation(async (year) => [{ typeId: 'annual', ...(year === thisYear ? { remaining: 20, used: 0, pending: 0 } : next) }]);
  const client = new QueryClient();
  clients.push(client);
  await render(
    <QueryClientProvider client={client}>
      <LeaveScreen />
    </QueryClientProvider>,
  );
  await screen.findByText('Annual');
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('LeaveScreen next-year line', () => {
  it('shows pending leave booked on next year’s balance', async () => {
    await show({ remaining: 19, used: 0, pending: 1 });
    expect(await screen.findByText('Next year: 1 pending · 19 days left')).toBeTruthy();
  });

  it('shows approved leave booked on next year’s balance', async () => {
    await show({ remaining: 18, used: 2, pending: 0 });
    expect(await screen.findByText('Next year: 2 approved · 18 days left')).toBeTruthy();
  });

  it('shows nothing extra when next year has nothing pending or approved', async () => {
    await show({ remaining: 20, used: 0, pending: 0 });
    expect(repos.leave.getBalances).toHaveBeenCalledWith(thisYear + 1);
    expect(screen.queryByText(/Next year/)).toBeNull();
  });

  it('leaves out "days left" for a type without an allowance', async () => {
    await show({ remaining: -1, used: 0, pending: 1 });
    expect(await screen.findByText('Next year: 1 pending')).toBeTruthy();
  });
});

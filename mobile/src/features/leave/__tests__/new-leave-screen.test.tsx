import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { repos } from '@/data';

import { NewLeaveScreen } from '../new-leave-screen';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }), router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({}) }));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('@/data', () => ({ repos: { leave: { getTypes: jest.fn(), getBalances: jest.fn(), preview: jest.fn() } } }));
jest.mock('../../schedule/queries', () => ({ useMonthSchedule: () => ({ holidays: [], leave: [] }) }));

const thisYear = new Date().getFullYear();
const client = new QueryClient();
afterAll(() => client.clear());

it('names each leave type card, with the next-year line when there is leave next year', async () => {
  const leave = jest.mocked(repos.leave);
  const type = { allowsHalfDay: true, requiresAttachment: false, minNoticeDays: 0 };
  leave.getTypes.mockResolvedValue([
    { id: 'annual', name: { en: 'Annual', fr: 'Annuel' }, ...type },
    { id: 'sick', name: { en: 'Sick', fr: 'Maladie' }, ...type },
  ]);
  leave.getBalances.mockImplementation(async (year) => [
    { typeId: 'annual', ...(year === thisYear ? { remaining: 20, used: 0, pending: 0 } : { remaining: 19, used: 0, pending: 1 }) },
    { typeId: 'sick', remaining: 10, used: 0, pending: 0 },
  ]);
  await render(
    <QueryClientProvider client={client}>
      <NewLeaveScreen />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('radio', { name: 'Annual. 20 days left. Next year: 1 pending · 19 days left' })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Sick. 10 days left' })).toBeTruthy();
});

it('limits a request dated next year by next year’s balance, not this year’s', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([{ id: 'annual', name: { en: 'Annual', fr: 'Annuel' }, allowsHalfDay: false, requiresAttachment: false, minNoticeDays: 0 }]);
  leave.getBalances.mockImplementation(async (year) => [{ typeId: 'annual', remaining: year === thisYear ? 0 : 5, used: 0, pending: 0 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 4, warnings: [], reviewer: 'Karim' });
  client.clear();
  await render(
    <QueryClientProvider client={client}>
      <NewLeaveScreen />
    </QueryClientProvider>,
  );
  await screen.findByRole('radio', { name: 'Annual. 0 days left' });
  for (let month = new Date().getMonth(); month < 12; month++) await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
  await fireEvent.press(screen.getByRole('button', { name: /^15 January/ }));
  await screen.findByText('4 days remaining');
  expect(screen.getByRole('button', { name: 'Review request' })).toBeEnabled();
});

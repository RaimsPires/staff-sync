import '@/test/native-stubs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { repos } from '@/data';
import { ApiError } from '@/data/http/client';

import { NewLeaveScreen } from '../new-leave-screen';

let mockParams: { editId?: string } = {};
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }), router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => mockParams }));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('@/data', () => ({
  AppError: jest.requireActual('@/data/repositories/types').AppError,
  repos: { leave: { get: jest.fn(), getTypes: jest.fn(), getBalances: jest.fn(), preview: jest.fn(), submit: jest.fn() } },
}));
jest.mock('../../schedule/queries', () => ({ useMonthSchedule: () => ({ holidays: [], leave: [] }) }));

const thisYear = new Date().getFullYear();
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
beforeEach(() => {
  client.clear();
  mockParams = {};
});
afterAll(() => client.clear());

it('names each leave type card, with the next-year line when there is leave next year', async () => {
  const leave = jest.mocked(repos.leave);
  const type = { allowsHalfDay: true, requiresAttachment: false, minNoticeDays: 0, yearlyAllowance: 20 };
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
  leave.getTypes.mockResolvedValue([{ id: 'annual', name: { en: 'Annual', fr: 'Annuel' }, allowsHalfDay: false, requiresAttachment: false, minNoticeDays: 0, yearlyAllowance: 20 }]);
  leave.getBalances.mockImplementation(async (year) => [{ typeId: 'annual', remaining: year === thisYear ? 0 : 5, used: 0, pending: 0 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 4, warnings: [], reviewer: 'Karim' });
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

const leaveType = (id: string, name: string, yearlyAllowance: number) => ({ id, name: { en: name, fr: name }, allowsHalfDay: false, requiresAttachment: false, minNoticeDays: 0, yearlyAllowance });
const open = () =>
  render(
    <QueryClientProvider client={client}>
      <NewLeaveScreen />
    </QueryClientProvider>,
  );
const pickNextMonth15th = async () => {
  await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
  await fireEvent.press(screen.getByRole('button', { name: /^15 / }));
};

it('lets a type without a yearly allowance be requested, with no balance warning', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([leaveType('unpaid', 'Unpaid', 0)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'unpaid', remaining: 0, used: 0, pending: 0 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: -1, warnings: ['exceeds_balance'], reviewer: 'Karim' });
  await open();
  await screen.findByRole('radio', { name: 'Unpaid' });
  await pickNextMonth15th();
  await screen.findByText('1 day requested');
  expect(screen.getByRole('button', { name: 'Review request' })).toBeEnabled();
  expect(screen.queryByText(/over balance/)).toBeNull();
  expect(screen.queryByText('Exceeds your balance')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Review request' }));
  expect(screen.queryByText('Balance after')).toBeNull();
});

it('says why the request cannot be previewed', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([leaveType('annual', 'Annual', 20)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'annual', remaining: 5, used: 0, pending: 0 }]);
  leave.preview.mockRejectedValue(new ApiError(422, 'CROSSES_YEAR', 'Split requests that cross a year end'));
  await open();
  await screen.findByRole('radio', { name: 'Annual. 5 days left' });
  await pickNextMonth15th();
  expect(await screen.findByText('A request cannot span two years. Make one request for each year.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Review request' })).toBeDisabled();
});

it('does not count the pending request being edited against its own balance', async () => {
  const leave = jest.mocked(repos.leave);
  const day = `${thisYear}-06-15`;
  mockParams = { editId: 'lv-1' };
  leave.get.mockResolvedValue({ id: 'lv-1', typeId: 'annual', start: day, end: day, days: 1, reason: '', status: 'pending', approver: 'Karim', timeline: [] });
  leave.getTypes.mockResolvedValue([leaveType('annual', 'Annual', 20)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'annual', remaining: 0, used: 19, pending: 1 }]);
  // The server gives the edited request's own day back.
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 0, warnings: [], reviewer: 'Karim' });
  await open();
  await screen.findByText('0 days remaining');
  expect(leave.preview).toHaveBeenLastCalledWith(expect.anything(), 'lv-1');
  expect(screen.getByRole('button', { name: 'Review request' })).toBeEnabled();
  expect(screen.queryByText('Exceeds your balance')).toBeNull();
});

it('counts a request sent back for changes like a pending one', async () => {
  const leave = jest.mocked(repos.leave);
  const day = `${thisYear}-06-15`;
  mockParams = { editId: 'lv-2' };
  leave.get.mockResolvedValue({ id: 'lv-2', typeId: 'annual', start: day, end: day, days: 1, reason: '', status: 'changes_requested', approver: 'Karim', timeline: [] });
  leave.getTypes.mockResolvedValue([leaveType('annual', 'Annual', 20)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'annual', remaining: 0, used: 19, pending: 1 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 0, warnings: [], reviewer: 'Karim' });
  await open();
  await screen.findByText('0 days remaining');
  expect(screen.getByRole('button', { name: 'Review request' })).toBeEnabled();
});

it('shows no balance on the card of a type without an allowance', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([leaveType('unpaid', 'Unpaid', 0)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'unpaid', remaining: 0, used: 0, pending: 0 }]);
  await open();
  await screen.findByRole('radio', { name: 'Unpaid' });
  expect(screen.queryByText(/days left/)).toBeNull();
});

it('blocks an overlapping request and says so', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([leaveType('annual', 'Annual', 20)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'annual', remaining: 5, used: 0, pending: 0 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 4, warnings: ['overlaps_leave'], reviewer: 'Karim' });
  await open();
  await screen.findByRole('radio', { name: 'Annual. 5 days left' });
  await pickNextMonth15th();
  expect(await screen.findByText('Overlaps another request')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Review request' })).toBeDisabled();
});

it('says why a submit failed', async () => {
  const leave = jest.mocked(repos.leave);
  leave.getTypes.mockResolvedValue([leaveType('annual', 'Annual', 20)]);
  leave.getBalances.mockResolvedValue([{ typeId: 'annual', remaining: 5, used: 0, pending: 0 }]);
  leave.preview.mockResolvedValue({ days: 1, remainingAfter: 4, warnings: [], reviewer: 'Karim' });
  leave.submit.mockRejectedValue(new ApiError(422, 'OVERLAPS_LEAVE', 'Request cannot be submitted'));
  await open();
  await screen.findByRole('radio', { name: 'Annual. 5 days left' });
  await pickNextMonth15th();
  await screen.findByText('4 days remaining');
  await fireEvent.press(screen.getByRole('button', { name: 'Review request' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Submit request' }));
  expect(await screen.findByText('You already have leave on some of these dates.')).toBeTruthy();
});

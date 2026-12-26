import '@/test/native-stubs';

import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Sentry from '@sentry/react-native';

import '@/core/i18n';

import { CrashScreen } from '../crash-screen';

jest.mock('@sentry/react-native', () => ({ captureException: jest.fn(), init: jest.fn(), wrap: (c: unknown) => c }));

it('says something went wrong, reports the error and offers a retry', async () => {
  const retry = jest.fn(async () => {});
  const error = new Error('boom');
  await render(<CrashScreen error={error} retry={retry} />);
  expect(screen.getByText('Something went wrong')).toBeTruthy();
  expect(screen.queryByText(/boom/)).toBeNull();
  expect(Sentry.captureException).toHaveBeenCalledWith(error);
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalled();
});

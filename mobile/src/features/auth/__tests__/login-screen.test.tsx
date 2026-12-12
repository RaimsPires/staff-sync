import '@/test/native-stubs';

import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { repos } from '@/data';
import { ApiError } from '@/data/http/client';

import { LoginScreen } from '../login-screen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/data', () => ({
  AppError: jest.requireActual('@/data/repositories/types').AppError,
  repos: { auth: { requestOtp: jest.fn() } },
}));

const UNREACHABLE = "We couldn't reach the server. Check your connection and try again.";

async function failToSignIn() {
  jest.mocked(repos.auth.requestOtp).mockRejectedValue(new ApiError(0, 'NETWORK', 'Network request failed'));
  await render(<LoginScreen />);
  await fireEvent.changeText(screen.getByLabelText('Phone number'), '0712345678');
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText(UNREACHABLE)).toBeTruthy();
}

it('drops the server error when switching between phone and email', async () => {
  await failToSignIn();
  await fireEvent.press(screen.getByText('Email'));
  expect(screen.queryByText(UNREACHABLE)).toBeNull();
});

it('drops the server error when another country is chosen', async () => {
  await failToSignIn();
  await fireEvent.press(screen.getByRole('button', { name: /\+225$/ }));
  await fireEvent.press(screen.getByText('France'));
  expect(screen.queryByText(UNREACHABLE)).toBeNull();
});

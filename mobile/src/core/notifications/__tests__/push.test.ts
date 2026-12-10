import * as Notifications from 'expo-notifications';

import { repos } from '@/data';

import { syncPushToken } from '../push';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
}));

const permissions = Notifications.getPermissionsAsync as jest.Mock;

describe('push token sync', () => {
  afterEach(() => jest.restoreAllMocks());

  it('registers the token when notifications are allowed', async () => {
    permissions.mockResolvedValue({ granted: true });
    const register = jest.spyOn(repos.profile, 'registerPushToken').mockResolvedValue(undefined);
    expect(await syncPushToken()).toBe(true);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('does nothing (and never prompts) when they are not', async () => {
    permissions.mockResolvedValue({ granted: false });
    const register = jest.spyOn(repos.profile, 'registerPushToken').mockResolvedValue(undefined);
    expect(await syncPushToken()).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });
});

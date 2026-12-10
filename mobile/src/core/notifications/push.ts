import * as Notifications from 'expo-notifications';

import { repos } from '@/data';

/**
 * Sends this phone's push token to the API if the user already allowed notifications.
 * Never prompts (the setup screen asks once). Safe to call often: the server just overwrites the token.
 */
export async function syncPushToken(): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return false;
  await repos.profile.registerPushToken();
  return true;
}

/** Re-sends the token whenever the OS rotates it. Returns the unsubscribe function. */
export function watchPushToken(): () => void {
  const sub = Notifications.addPushTokenListener(() => void syncPushToken().catch(() => undefined));
  return () => sub.remove();
}

import type { Fix } from './use-site-proximity';

export type { Fix };

/** Well under the server's time tolerance (300 s by default), leaving room for the selfie upload. */
const MAX_FIX_AGE_MS = 60_000;

/**
 * The fix is taken when the check-in screen opens, but its time is sent as the moment of the check-in and the server
 * flags TIME_TAMPERED when that is too far from its own clock. So a screen left open gets a new fix before sending.
 * If none can be taken the old one is sent, and the server judges it.
 */
export async function freshFix(current: Fix, capture: () => Promise<Fix>, now = Date.now()): Promise<Fix> {
  if (now - current.capturedAt.getTime() <= MAX_FIX_AGE_MS) return current;
  return capture().catch(() => current);
}

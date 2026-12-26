import i18next from 'i18next';

import { request } from '../client';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `key-${++n}`, __esModule: true };
});
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
jest.mock('@/core/update-required', () => ({ useUpdateRequired: { getState: () => ({ flag: jest.fn() }) } }));
jest.mock('@/core/security/secure-storage', () => ({ SecureKeys: { session: 's' }, secureStorage: { get: async () => null, set: async () => undefined, remove: async () => undefined } }));
jest.mock('@/core/security/device-id', () => ({ getOrCreateDeviceId: async () => 'dev' }));

type Call = { method: string; key?: string };
const calls: Call[] = [];
let plan: ('network' | 500 | 400 | 200)[] = [];

beforeEach(() => {
  calls.length = 0;
  plan = [];
  (globalThis as { fetch: unknown }).fetch = jest.fn(async (_url: string, init: { method: string; headers: Record<string, string> }) => {
    calls.push({ method: init.method, key: init.headers['idempotency-key'] });
    const next = plan.shift() ?? 200;
    if (next === 'network') throw new Error('offline');
    return { ok: next < 400, status: next, json: async () => ({ ok: true }) };
  });
});

describe('Idempotency-Key', () => {
  it('sends a key on POST/PATCH but not on reads, sign-in or tickets', async () => {
    await request('POST', '/me/leave/requests', { body: { a: 1 } });
    await request('PATCH', '/chat/messages/1', { body: { a: 1 } });
    await request('GET', '/me');
    await request('POST', '/auth/otp/request', { public: true, body: {} });
    await request('POST', '/chat/ticket');
    expect(calls.map((c) => !!c.key)).toEqual([true, true, false, false, false]);
  });

  it('a new action gets a new key', async () => {
    await request('POST', '/me/leave/requests', { body: { a: 1 } });
    await request('POST', '/me/leave/requests', { body: { a: 1 } });
    expect(calls[0].key).not.toBe(calls[1].key);
  });

  it('repeating a save whose outcome was never learned reuses its key', async () => {
    plan = ['network'];
    await expect(request('POST', '/chat/conversations/1/messages', { body: { body: 'hi' } })).rejects.toThrow();
    plan = [500];
    await expect(request('POST', '/chat/conversations/1/messages', { body: { body: 'hi' } })).rejects.toThrow();
    await request('POST', '/chat/conversations/1/messages', { body: { body: 'hi' } });
    expect(new Set(calls.map((c) => c.key)).size).toBe(1);
  });

  it('a refused request (4xx) does not keep its key', async () => {
    plan = [400];
    await expect(request('POST', '/me/leave/requests', { body: { a: 2 } })).rejects.toThrow();
    await request('POST', '/me/leave/requests', { body: { a: 2 } });
    expect(calls[0].key).not.toBe(calls[1].key);
  });
});

describe('Accept-Language', () => {
  it('tells the server which language the person reads', async () => {
    let sent: Record<string, string> = {};
    (globalThis as { fetch: unknown }).fetch = jest.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      sent = init.headers;
      return { ok: true, status: 200, json: async () => ({}) };
    });
    await i18next.init({ lng: 'fr', resources: {} });
    await request('GET', '/me');
    expect(sent['accept-language']).toBe('fr');
  });
});

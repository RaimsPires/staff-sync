import AsyncStorage from '@react-native-async-storage/async-storage';

import { repos } from '..';
import { AppError } from '../repositories/types';
import { selectPending, useOfflineQueue } from '../offline-queue';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// No native AES under Jest: a reversible stand-in, so the real encrypted-storage wrapper is still exercised.
jest.mock('@/core/security/encrypted-storage', () => ({
  ...jest.requireActual('@/core/security/encrypted-storage'),
  keychainCipher: () => ({
    cipher: async () => ({
      encrypt: async (plain: string) => [...plain].reverse().join(''),
      decrypt: async (sealed: string) => [...sealed].reverse().join(''),
    }),
    forgetKey: () => mockForgetKey(),
  }),
}));
jest.mock('expo-file-system', () => ({
  File: function MockFile(this: { delete: () => void }, mockUri: string) {
    this.delete = () => mockDeleted.push(mockUri);
  },
}));

// Read lazily by the mocks above, so declaring them after the (hoisted) mocks is fine.
const mockForgetKey = jest.fn(async () => undefined);
const mockDeleted: string[] = [];

const flush = () => new Promise((r) => setTimeout(r, 0));

const proxy = {
  id: 'p1',
  employeeName: 'Awa Sanogo',
  input: {
    employeeId: 'u-joseph',
    photoUri: 'file:///photo.jpg',
    type: 'check_in' as const,
    managerPosition: { lat: 4.05, lng: 9.76, accuracyM: 8, mocked: false, capturedAt: new Date().toISOString() },
  },
};

beforeEach(() => {
  useOfflineQueue.setState({ events: [], notes: [], proxies: [], ownerId: null, syncing: false });
  mockDeleted.length = 0;
  mockForgetKey.mockClear();
});

describe('offline queue', () => {
  it('counts events, notes and proxy checks together', () => {
    const q = useOfflineQueue.getState();
    q.enqueueNote({ id: 'n1', employeeId: 'u-paul', note: 'late' });
    q.enqueueProxy(proxy);
    expect(selectPending(useOfflineQueue.getState())).toBe(2);
  });

  it('keeps only the newest note per employee', () => {
    const q = useOfflineQueue.getState();
    q.enqueueNote({ id: 'n1', employeeId: 'u-paul', note: 'first' });
    q.enqueueNote({ id: 'n2', employeeId: 'u-paul', note: 'second' });
    expect(useOfflineQueue.getState().notes).toEqual([{ id: 'n2', employeeId: 'u-paul', note: 'second' }]);
  });

  it('never stores a PIN on a queued proxy check', () => {
    useOfflineQueue.getState().enqueueProxy(proxy);
    expect(JSON.stringify(useOfflineQueue.getState().proxies)).not.toMatch(/pin/i);
  });

  it('replays queued notes and proxy checks, then empties the queue', async () => {
    const note = jest.spyOn(repos.manager, 'addNote').mockResolvedValue(undefined);
    const check = jest.spyOn(repos.manager, 'proxyCheck').mockResolvedValue({ entry: {} as never, flags: [] });
    const q = useOfflineQueue.getState();
    q.enqueueNote({ id: 'n1', employeeId: 'u-paul', note: 'late' });
    q.enqueueProxy(proxy);
    const result = await useOfflineQueue.getState().sync();
    expect(note).toHaveBeenCalledWith('u-paul', 'late');
    // The queued id doubles as the idempotency key, so a replay after a lost response is not recorded twice.
    expect(check).toHaveBeenCalledWith({ ...proxy.input, clientEventId: proxy.id });
    expect(result).toEqual({ synced: 2, remaining: 0 });
    expect(selectPending(useOfflineQueue.getState())).toBe(0);
  });

  it('keeps items that failed for network reasons and drops ones the server decided', async () => {
    jest.spyOn(repos.manager, 'proxyCheck').mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new AppError('UNSCHEDULED'));
    const q = useOfflineQueue.getState();
    q.enqueueProxy({ ...proxy, id: 'a' });
    q.enqueueProxy({ ...proxy, id: 'b' });
    await useOfflineQueue.getState().sync();
    expect(useOfflineQueue.getState().proxies.map((p) => p.id)).toEqual(['a']);
  });

  it('stores the queue encrypted, never as readable JSON', async () => {
    useOfflineQueue.getState().enqueueNote({ id: 'n1', employeeId: 'u-paul', note: 'arrived late' });
    await flush();
    const raw = await AsyncStorage.getItem('staffsync.offline-queue');
    expect(raw).toMatch(/^enc1:/);
    expect(raw).not.toContain('arrived late');
  });

  it('deletes the photo of a proxy check once the server has answered', async () => {
    jest.spyOn(repos.manager, 'proxyCheck').mockResolvedValue({ entry: {} as never, flags: [] });
    useOfflineQueue.getState().enqueueProxy(proxy);
    await useOfflineQueue.getState().sync();
    expect(mockDeleted).toEqual(['file:///photo.jpg']);
  });

  it('keeps the photo while the proxy check is still waiting to sync', async () => {
    jest.spyOn(repos.manager, 'proxyCheck').mockRejectedValue(new Error('network'));
    useOfflineQueue.getState().enqueueProxy(proxy);
    await useOfflineQueue.getState().sync();
    expect(mockDeleted).toEqual([]);
  });

  it("wipes another user's queue when someone else signs in", async () => {
    await useOfflineQueue.getState().claim('user-a');
    useOfflineQueue.getState().enqueueProxy(proxy);
    await useOfflineQueue.getState().claim('user-a');
    expect(selectPending(useOfflineQueue.getState())).toBe(1); // same user again: kept

    await useOfflineQueue.getState().claim('user-b');
    expect(selectPending(useOfflineQueue.getState())).toBe(0);
    expect(useOfflineQueue.getState().ownerId).toBe('user-b');
    expect(mockDeleted).toEqual(['file:///photo.jpg']);
  });

  it('clear() empties the queue, its storage and the encryption key', async () => {
    useOfflineQueue.getState().enqueueNote({ id: 'n1', employeeId: 'u-paul', note: 'late' });
    await flush();
    await useOfflineQueue.getState().clear();
    expect(selectPending(useOfflineQueue.getState())).toBe(0);
    await flush();
    // The old blob is removed; at most an empty, encrypted queue is written back.
    const raw = await AsyncStorage.getItem('staffsync.offline-queue');
    expect(raw === null || !raw.includes('late')).toBe(true);
    if (raw) expect([...raw.slice(5)].reverse().join('')).toContain('"notes":[]');
    expect(mockForgetKey).toHaveBeenCalled();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { repos } from '@/data';

import { useLeaveRequest } from '../queries';

jest.mock('@/data', () => ({ repos: { leave: { get: jest.fn() } } }));

describe('useLeaveRequest', () => {
  it('does not request anything without an id (new request, not an edit)', async () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { unmount } = await renderHook(() => useLeaveRequest(undefined), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(repos.leave.get).not.toHaveBeenCalled();
    await unmount();
    client.clear(); // drops the cache's garbage-collection timer, which would keep jest open
  });
});

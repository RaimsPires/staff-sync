import { useQuery } from '@tanstack/react-query';

import { repos } from '@/data';
import { qk } from '@/data/query-keys';

export const useLeaveTypes = () => useQuery({ queryKey: qk.leaveTypes, queryFn: () => repos.leave.getTypes() });
export const useLeaveBalances = (year = new Date().getFullYear()) =>
  useQuery({ queryKey: [...qk.leaveBalances, year], queryFn: () => repos.leave.getBalances(year) });
export const useLeaveRequests = () => useQuery({ queryKey: qk.leaveList, queryFn: () => repos.leave.list() });
export const useLeaveRequest = (id?: string) => useQuery({ queryKey: qk.leave(id ?? ''), queryFn: () => repos.leave.get(id!), enabled: !!id });

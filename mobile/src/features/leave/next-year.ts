import { useTranslation } from 'react-i18next';

import type { LeaveBalance } from '@/domain';

import { useLeaveBalances } from './queries';

/**
 * A request dated next year is booked on next year's balance. This gives the short line that says so beside this year's
 * figures, or `undefined` when next year has nothing pending or approved.
 */
export function useNextYearLine() {
  const { t } = useTranslation();
  const { data: balances = [] } = useLeaveBalances(new Date().getFullYear() + 1);
  const line = (b?: LeaveBalance) => {
    if (!b || (b.pending <= 0 && b.used <= 0)) return undefined;
    const details = [
      b.pending > 0 ? t('leave.pendingLabel', { n: b.pending }) : '',
      b.used > 0 ? t('leave.approvedLabel', { count: b.used }) : '',
      b.remaining + b.used + b.pending > 0 ? t('leave.remaining', { count: b.remaining }) : '', // none without an allowance
    ];
    return t('leave.nextYear', { details: details.filter(Boolean).join(' · ') });
  };
  return { balances, lineOf: (typeId: string) => line(balances.find((b) => b.typeId === typeId)) };
}

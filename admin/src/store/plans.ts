import { create } from "zustand";
import { billingEnabled } from "@/lib/launch-flags";
import { SEED_FEATURES, SEED_PLANS, TRIAL_DAYS } from "@/data/plans";
import type { BillingCycle, Plan, PlanFeature, PlanId, Subscription } from "@/types/plans";

/**
 * The plan catalogue and the company's subscription, held in memory.
 * The plan cards' copy ships with the app; the subscription stays null until `services/billing` has read it.
 */
interface PlansState {
  plans: Plan[];
  features: PlanFeature[];
  /** Null until billing has loaded (or when the user may not read it). */
  subscription: Subscription | null;
  /** Free trial length in days. */
  trialDays: number;
  load: (data: { plans: Plan[]; features: PlanFeature[]; subscription: Subscription | null; trialDays: number }) => void;
  /** Starts the free trial on the plan chosen while signing up. */
  startTrial: (planId: PlanId, billing: BillingCycle) => void;
  changePlan: (planId: PlanId, billing: BillingCycle) => void;
  setBilling: (billing: BillingCycle) => void;
}

export const usePlans = create<PlansState>((set) => ({
  plans: SEED_PLANS,
  features: SEED_FEATURES,
  subscription: null,
  trialDays: TRIAL_DAYS,
  load: (data) => set(data),
  startTrial: (planId, billing) => set((s) => {
    const now = new Date();
    const ends = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + s.trialDays));
    return { subscription: { seatsUsed: 0, seatLimit: null, ...s.subscription, planId, billing, renewsOn: null, trialEndsOn: ends.toISOString().slice(0, 10) } };
  }),
  changePlan: (planId, billing) => set((s) => (s.subscription ? { subscription: { ...s.subscription, planId, billing } } : {})),
  setBilling: (billing) => set((s) => (s.subscription ? { subscription: { ...s.subscription, billing } } : {})),
}));

/** The plan the company is on, or null while the subscription is unknown. */
export const useCurrentPlan = (): Plan | null => {
  const plans = usePlans((s) => s.plans);
  const id = usePlans((s) => s.subscription?.planId);
  return id ? (plans.find((p) => p.id === id) ?? null) : null;
};

/** Employee seats the server allows, or null when unknown (billing not loaded or not permitted). */
export const useSeatLimit = (): number | null => usePlans((s) => (billingEnabled ? (s.subscription?.seatLimit ?? null) : null));

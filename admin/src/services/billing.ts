import { ApiError, api } from "@/lib/api";
import { staleCheck } from "@/store/load-errors";
import { usePlans } from "@/store/plans";
import type { BillingCycle, Plan, PlanId } from "@/types/plans";

/** Server plan keys behind the plan cards on screen. */
const SERVER_PLAN: Record<PlanId, string> = { starter: "starter", business: "growth", enterprise: "scale" };
const UI_PLAN: Record<string, PlanId> = { trial: "starter", starter: "starter", growth: "business", scale: "enterprise" };

interface ApiBilling {
  plan: string;
  seat_limit: number;
  seats_used: number;
  trial_ends_at: string | null;
  current_period_end: string | null;
  has_billing_account: boolean;
}

export interface Invoice {
  id: string;
  number: string | null;
  status: string;
  /** Minor units (cents). */
  amountDue: number;
  currency: string;
  /** ISO date. */
  date: string;
  pdf: string | null;
  url: string | null;
}

const isoDay = (v: string | null) => (v ? v.slice(0, 10) : null);

type ApiPlan = { key: string; seat_limit: number };

/** The server's plan list (any signed-in user may read it); empty when it cannot be read. */
const fetchPlans = () => api.get<ApiPlan[]>("/billing/plans").catch((): ApiPlan[] => []);

/** The plan cards with the server's seat limits; the cards' own copy ships with the app and stays when there are none. */
const withLimits = (list: Plan[], plans: ApiPlan[]): Plan[] => {
  const limits = new Map(plans.map((p) => [p.key, p.seat_limit]));
  return list.map((p) => (limits.has(SERVER_PLAN[p.id]) ? { ...p, employeeCap: limits.get(SERVER_PLAN[p.id]) ?? p.employeeCap } : p));
};

/**
 * The public plan catalogue only, for someone without the billing permission (the plans page, read-only). Never throws:
 * without an answer the static catalogue the app ships with stays.
 */
export async function loadPlanCatalogue(): Promise<void> {
  const stale = staleCheck();
  const plans = await fetchPlans();
  if (stale() || !plans.length) return;
  usePlans.setState((s) => ({ plans: withLimits(s.plans, plans) }));
}

/** The company's subscription and seat limits, from the server (needs the billing permission). */
export async function loadBilling(): Promise<{ hasBillingAccount: boolean }> {
  const stale = staleCheck();
  const [b, plans] = await Promise.all([api.get<ApiBilling>("/billing"), fetchPlans()]);
  if (stale()) return { hasBillingAccount: b.has_billing_account };
  usePlans.setState((s) => ({
    plans: withLimits(s.plans, plans),
    // The server does not say which cycle is billed: keep the one chosen on screen, monthly by default.
    subscription: { billing: s.subscription?.billing ?? "monthly", planId: UI_PLAN[b.plan] ?? "starter", renewsOn: isoDay(b.current_period_end), trialEndsOn: b.plan === "trial" ? isoDay(b.trial_ends_at) : null, seatsUsed: b.seats_used, seatLimit: b.seat_limit },
  }));
  return { hasBillingAccount: b.has_billing_account };
}

/** Billing runs through Stripe; a server without it answers 503. */
export const isBillingUnavailable = (e: unknown): boolean => e instanceof ApiError && (e.code === "BILLING_NOT_CONFIGURED" || e.code === "PRICE_NOT_CONFIGURED");

/** Start a checkout for a plan and send the browser to it. */
export async function startCheckout(planId: PlanId, billing: BillingCycle): Promise<void> {
  const seats = Math.max(usePlans.getState().subscription?.seatsUsed ?? 0, 1);
  const { url } = await api.post<{ url: string }>("/billing/checkout", { plan: SERVER_PLAN[planId], interval: billing === "yearly" ? "year" : "month", seats });
  window.location.assign(url);
}

/** Open the payment provider's customer portal (card, invoices, cancellation). */
export async function openBillingPortal(): Promise<void> {
  const { url } = await api.post<{ url: string }>("/billing/portal");
  window.location.assign(url);
}

export async function loadInvoices(): Promise<Invoice[]> {
  const rows = await api.get<{ id: string; number: string | null; status: string; amount_due: number; currency: string; created: number; pdf: string | null; url: string | null }[]>("/billing/invoices");
  return rows.map((r) => ({ id: r.id, number: r.number, status: r.status, amountDue: r.amount_due, currency: r.currency.toUpperCase(), date: new Date(r.created * 1000).toISOString().slice(0, 10), pdf: r.pdf, url: r.url }));
}

/** A ZIP of the company's data. The server builds it now and also e-mails the link; it is limited to once an hour. */
export async function requestExport(): Promise<string> {
  return (await api.post<{ download_url: string }>("/company/export")).download_url;
}

/** Schedule the company's deletion; the name must match exactly. */
export async function scheduleDeletion(confirmName: string): Promise<void> {
  await api.post("/company/delete", { confirm_name: confirmName });
}

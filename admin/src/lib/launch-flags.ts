/**
 * Features that are built but not offered at launch. Both are off unless the build sets the variable to "true" (or "1").
 * NEXT_PUBLIC_ variables are read when the admin is built, not when it runs.
 */
export interface LaunchFlags { billingEnabled: boolean; ssoEnabled: boolean }

const on = (v: string | undefined) => ["true", "1"].includes((v ?? "").trim().toLowerCase());

export const readLaunchFlags = (env: { billing?: string; sso?: string }): LaunchFlags => ({ billingEnabled: on(env.billing), ssoEnabled: on(env.sso) });

// The literal `process.env.NEXT_PUBLIC_*` accesses are what Next.js replaces at build time.
const flags = readLaunchFlags({ billing: process.env.NEXT_PUBLIC_BILLING_ENABLED, sso: process.env.NEXT_PUBLIC_SSO_ENABLED });

/** Billing screens, plan limits and upgrade prompts. */
export const billingEnabled: boolean = flags.billingEnabled;
/** The Google and Microsoft sign-in buttons. */
export const ssoEnabled: boolean = flags.ssoEnabled;

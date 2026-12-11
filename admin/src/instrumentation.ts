// Server-side error reporting for the dashboard (Node and edge runtimes). Same switch as the browser:
// NEXT_PUBLIC_SENTRY_DSN empty = Sentry is never initialised and nothing is sent.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export function register() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  });
}

export const onRequestError: typeof Sentry.captureRequestError = (...args) => {
  if (dsn) Sentry.captureRequestError(...args);
};

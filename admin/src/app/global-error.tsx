"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import "./globals.css";

/** The root layout itself failed: no translation provider here, so both languages are written out. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center font-sans">
        <h1 className="m-0 text-2xl font-semibold">Something went wrong · Une erreur est survenue</h1>
        <button onClick={reset} className="cursor-pointer rounded-[9px] border border-solid border-border-strong bg-surface px-4 py-2 text-text">
          Try again · Réessayer
        </button>
      </body>
    </html>
  );
}

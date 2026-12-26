"use client";

import * as Sentry from "@sentry/nextjs";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";

/** Body of the `error.tsx` files. Reporting does nothing when no DSN is set. */
export function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("Errors");
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <ErrorState title={t("title")} body={t("body")} home={t("home")}>
      <Button variant="primary" onClick={reset}>{t("retry")}</Button>
    </ErrorState>
  );
}

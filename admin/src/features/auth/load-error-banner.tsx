"use client";

import { CircleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLoadErrors, type LoadKey } from "@/store/load-errors";

/** Stays on screen while any area failed to load, naming them, with one button that retries them all. */
export function LoadErrorBanner() {
  const t = useTranslations("loadErrors");
  const format = useFormatter();
  const errors = useLoadErrors((s) => s.errors);
  const [retrying, setRetrying] = useState(false);
  const keys = Object.keys(errors) as LoadKey[];
  if (keys.length === 0) return null;

  const retry = async () => {
    setRetrying(true);
    try {
      await Promise.all(keys.map((k) => errors[k]?.retry()));
    } finally {
      setRetrying(false);
    }
  };

  const areas = format.list(keys.map((k) => t(`areas.${k}`)));
  return (
    <div role="alert" className="fixed bottom-4 left-1/2 z-50 flex w-[min(560px,calc(100vw-32px))] -translate-x-1/2 animate-rise items-center gap-2.5 rounded-[10px] bg-bad-bg px-3.5 py-2.5 text-bad shadow-lg">
      <CircleAlert size={18} className="flex-none" />
      <div className="flex-1 text-[13px] font-medium">{t("title", { areas })}</div>
      <Button size="sm" onClick={retry} disabled={retrying}>{t("retry")}</Button>
    </div>
  );
}

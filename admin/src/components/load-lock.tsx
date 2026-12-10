"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useLoadErrors, useLoaded, type LoadKey } from "@/store/load-errors";

/**
 * True while the area's data has not loaded: its forms must not save, or a save would write the blanks (or demo
 * values) on screen over the real data.
 */
export function useLocked(key: LoadKey): boolean {
  return !useLoaded(key);
}

/**
 * Stands in for a detail page whose data has not loaded yet, so it never says "not found" too early: a spinner
 * while loading, and once the load failed a plain note (the load-error banner above offers the retry).
 */
export function NotLoaded({ area }: { area: LoadKey }) {
  const t = useTranslations("loadErrors");
  const failed = useLoadErrors((s) => !!s.errors[area]);
  if (failed) return <div role="status" className="grid h-64 place-items-center text-[13.5px] text-text-3">{t("title", { areas: t(`areas.${area}`) })}</div>;
  return (
    <div role="status" aria-busy className="grid h-64 place-items-center">
      <span className="box-border size-6 animate-spin-fast rounded-full border-2 border-solid border-border-strong border-t-accent" />
      <span className="sr-only">{t("loading")}</span>
    </div>
  );
}

/** One-line explanation shown once per locked form or screen. Renders nothing when `locked` is false. */
export function LockedHint({ locked, className }: { locked: boolean; className?: string }) {
  const t = useTranslations("loadErrors");
  if (!locked) return null;
  return (
    <p role="note" className={cn("m-0 flex items-center gap-1.5 text-[12.5px] font-medium text-warn", className)}>
      <Lock size={13} className="flex-none" />
      {t("locked")}
    </p>
  );
}

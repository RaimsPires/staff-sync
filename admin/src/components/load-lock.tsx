"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useLoaded, type LoadKey } from "@/store/load-errors";

/**
 * True while the area's data has not loaded: its forms must not save, or a save would write the blanks (or demo
 * values) on screen over the real data.
 */
export function useLocked(key: LoadKey): boolean {
  return !useLoaded(key);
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

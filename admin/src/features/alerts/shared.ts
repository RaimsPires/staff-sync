import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import type { AlertItem, AlertReason, AlertStatus, Severity } from "@/data/alerts";
import { addDaysIso, daysBetween, isoOfInstant, labelOfIso, todayIso } from "@/lib/dates";
import { zoneOfSite } from "@/lib/zones";

type ToneName = "bad" | "warn" | "orange" | "violet" | "info" | "neutral";

export const REASON_TONE: Record<AlertReason, { name: ToneName; className: string }> = {
  geo: { name: "bad", className: "bg-bad-bg text-bad" },
  mock: { name: "bad", className: "bg-bad-bg text-bad" },
  acc: { name: "warn", className: "bg-warn-bg text-warn" },
  tamper: { name: "bad", className: "bg-bad-bg text-bad" },
  unas: { name: "orange", className: "bg-orange-bg text-orange" },
  dev: { name: "violet", className: "bg-violet-bg text-violet" },
  miss: { name: "info", className: "bg-info-bg text-info" },
  uns: { name: "orange", className: "bg-orange-bg text-orange" },
  unc: { name: "neutral", className: "bg-neutral-bg text-neutral" },
  offl: { name: "warn", className: "bg-warn-bg text-warn" },
};

export const SEVERITY_DOT: Record<Severity, string> = { high: "var(--bad-dot)", med: "var(--warn-dot)", low: "var(--neutral-dot)" };

export const STATUS_STYLE: Record<AlertStatus, { className: string }> = {
  open: { className: "bg-warn-bg text-warn" },
  approved: { className: "bg-ok-bg text-ok" },
  rejected: { className: "bg-bad-bg text-bad" },
};

/**
 * "Today · 08:12", "Yesterday · 07:20" or "Oct 14 · 06:58" for an alert; dates only with `dateOnly`. The date is the
 * alert's `createdAt` read in its site's zone (the company's when the site has none); without one, `days` before today.
 */
export function useAlertWhen() {
  const t = useTranslations("Alerts");
  const locale = useLocale();
  return useCallback(
    (item: Pick<AlertItem, "site" | "days" | "time" | "createdAt" | "isCheckInTime">, dateOnly = false): string => {
      const tz = zoneOfSite(item.site);
      const today = todayIso(tz);
      const iso = item.createdAt ? isoOfInstant(item.createdAt, tz) : addDaysIso(today, -item.days);
      const ago = daysBetween(iso, today);
      const day = ago === 0 ? t("today") : ago === 1 ? t("yesterday") : labelOfIso(iso, locale, { month: "short", day: "numeric" });
      if (dateOnly || !item.time) return day;
      return `${day} · ${item.isCheckInTime ? t("inTime", { time: item.time }) : item.time}`;
    },
    [t, locale],
  );
}

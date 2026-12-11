"use client";

import { RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Health = "checking" | "ok" | "problem" | "unreachable";

/** The health check is served under the API prefix (`<api base>/health/ready`, i.e. `/api/v1/health/ready`), same base as every other call. */
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/+$/, "");
const TIMEOUT_MS = 5000;

const DOT: Record<Health, string> = {
  checking: "bg-neutral-dot animate-shimmer",
  ok: "bg-ok-dot",
  problem: "bg-warn-dot",
  unreachable: "bg-bad-dot",
};

/** Asks the API whether it and its database and cache are up. Any non-200 answer is a problem; no answer is unreachable. */
async function probe(): Promise<Exclude<Health, "checking">> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${apiBase}/health/ready`, { cache: "no-store", signal: controller.signal });
    return res.status === 200 ? "ok" : "problem";
  } catch {
    return "unreachable";
  } finally {
    clearTimeout(timer);
  }
}

/** Live status card: checks the API on mount and on "Check again", and shows when it last checked. */
export function StatusCheck() {
  const t = useTranslations("Legal.status");
  const locale = useLocale();
  const [health, setHealth] = useState<Health>("checking");
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const settle = useCallback((result: Exclude<Health, "checking">) => {
    setHealth(result);
    setCheckedAt(new Date());
  }, []);

  useEffect(() => {
    let live = true;
    void probe().then((result) => {
      if (live) settle(result);
    });
    return () => {
      live = false;
    };
  }, [settle]);

  const retry = () => {
    setHealth("checking");
    void probe().then(settle);
  };

  const checking = health === "checking";

  return (
    <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
      <div role="status" aria-live="polite" className="flex items-center gap-3">
        <span className={cn("size-3 shrink-0 rounded-full", DOT[health])} aria-hidden />
        <span className="text-[18px] font-semibold text-text">{t(health)}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-text-3">
          {checkedAt ? t("checkedAt", { time: checkedAt.toLocaleTimeString(locale) }) : " "}
        </span>
        <button
          type="button"
          onClick={retry}
          disabled={checking}
          className="flex h-9 items-center gap-2 rounded-[9px] border border-border bg-transparent px-3 text-[13px] font-medium text-text-2 hover:bg-hover disabled:opacity-60"
        >
          <RefreshCw size={14} className={cn(checking && "animate-spin-fast")} aria-hidden />
          {t("retry")}
        </button>
      </div>
    </div>
  );
}

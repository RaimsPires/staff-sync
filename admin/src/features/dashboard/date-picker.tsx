"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { addDaysIso, labelOfIso, lastWeekdayBefore, pickerMonths } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * Picks a date in the loaded history window (today and the 30 days before it), one grid per month the window
 * touches, with quick shortcuts. Dates are ISO (`YYYY-MM-DD`) in `zone`.
 */
export function DatePicker({ value, today, zone, onChange }: { value: string; today: string; zone: string; onChange: (iso: string) => void }) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const [open, setOpen] = useState(false);

  const months = useMemo(() => pickerMonths(today), [today]);
  const lastMonday = lastWeekdayBefore(today, 0);
  const weekdays = Array.from({ length: 7 }, (_, i) => labelOfIso(addDaysIso(lastMonday, i), locale, { weekday: "narrow" }));
  const label = (iso: string) => labelOfIso(iso, locale, { weekday: "short", day: "numeric", month: "short" });
  const quick: [string, string][] = [
    [today, t("today")],
    [addDaysIso(today, -1), t("yesterday")],
    [lastMonday, t("lastMonday")],
  ];

  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "flex h-9 items-center gap-2 rounded-[9px] border border-solid bg-surface px-3 text-[13px] font-medium text-text",
          open ? "border-accent" : "border-border-strong",
        )}
      >
        <CalendarDays size={15} className="text-text-3" />
        {value === today ? `${t("today")}, ${label(today)}` : label(value)}
        <ChevronDown size={14} className="text-text-3" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[29]" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label={t("pickDate")}
            className="absolute right-0 top-[calc(100%+8px)] z-30 max-h-[min(560px,calc(100vh-140px))] w-[292px] animate-rise overflow-auto rounded-xl border border-border bg-surface p-3.5 shadow-pop"
          >
            <div className="mb-3 flex gap-1.5">
              {quick.map(([iso, text]) => (
                <button
                  key={text}
                  onClick={() => pick(iso)}
                  className={cn(
                    "h-[30px] flex-1 rounded-lg border border-solid text-[12.5px] font-medium",
                    value === iso ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-text-2",
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
            {months.map((m, mi) => (
              <div key={m.month} className={cn(mi > 0 && "mt-3")}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold">{labelOfIso(`${m.month}-01`, locale, { month: "long", year: "numeric" })}</span>
                  {mi === 0 && <span className="text-[11.5px] text-text-3">{zone}</span>}
                </div>
                <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[11px] text-text-3">
                  {weekdays.map((w, i) => (
                    <span key={i}>{w}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {Array.from({ length: m.lead }, (_, i) => (
                    <span key={`lead-${i}`} />
                  ))}
                  {m.days.map((iso) => {
                    const selected = iso === value;
                    return (
                      <button
                        key={iso}
                        onClick={() => pick(iso)}
                        aria-pressed={selected}
                        aria-label={label(iso)}
                        className={cn(
                          "h-[34px] rounded-lg border-0 text-[13px]",
                          selected ? "bg-accent font-semibold text-white" : "bg-transparent text-text hover:bg-hover",
                          iso === today && !selected && "font-semibold shadow-[inset_0_0_0_1.5px_var(--accent)]",
                        )}
                      >
                        {Number(iso.slice(8, 10))}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

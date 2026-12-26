"use client";

import { Search, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { createRecord, instantOn, jobKeyOf } from "@/services/attendance";
import { useOrg } from "@/lib/org";
import { addDaysIso, labelOfIso } from "@/lib/dates";
import { formatTime, parseTime, wrapDelta } from "@/lib/time";
import { useSiteToday } from "@/lib/use-site-today";
import { useSettings } from "@/store/settings";
import { useSites } from "@/store/sites";
import { cn } from "@/lib/utils";
import { useData } from "@/store/data";
import { useEmployees } from "@/store/employees";
import type { Employee } from "@/types/employee";
import type { AttendanceRecord, RecordStatus } from "@/types/domain";
import { windowOf, withDate } from "./model";

const STATUSES: RecordStatus[] = ["ontime", "late", "early", "absent", "missing", "overtime", "leave", "holiday"];
const NO_TIMES: RecordStatus[] = ["absent", "leave", "holiday"];
const field = "h-[38px] rounded-[9px] border border-solid bg-surface px-2.5 text-[13.5px] text-text outline-none focus:border-accent";

/** Creates a record for someone who could not check in. A reason is mandatory and overlaps are blocked. */
export function AddRecordDialog({
  open,
  onClose,
  siteIds,
  actor,
  onOpenRecord,
}: {
  open: boolean;
  onClose: () => void;
  siteIds: string[];
  actor: string;
  onOpenRecord: (id: number) => void;
}) {
  return open ? <Form siteIds={siteIds} actor={actor} onClose={onClose} onOpenRecord={onOpenRecord} /> : null;
}

function Form({ siteIds, actor, onClose, onOpenRecord }: { siteIds: string[]; actor: string; onClose: () => void; onOpenRecord: (id: number) => void }) {
  const org = useOrg();
  const t = useTranslations("Attendance.add");
  const locale = useLocale();
  const { todayOf, today: screenToday } = useSiteToday(siteIds);
  // Zones for the overlap check, read reactively so it recomputes once the sites and company settings load.
  const sites = useSites((s) => s.sites);
  const companyTz = useSettings((s) => s.values.tz);
  const tStatus = useTranslations("Status");
  const tJobs = useTranslations("Data.jobs");
  const tKinds = useTranslations("Drawer.kinds");
  const toast = useToast();
  const today = useData((s) => s.today);
  const history = useData((s) => s.history);

  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [empId, setEmpId] = useState<string | null>(null);
  const [site, setSite] = useState("");
  /** The date picked, or "" for the site's today. */
  const [picked, setDate] = useState("");
  const [timeIn, setTimeIn] = useState("08:00");
  const [timeOut, setTimeOut] = useState("17:00");
  const [status, setStatus] = useState<"auto" | RecordStatus>("auto");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);

  const employees = useEmployees((s) => s.employees);
  const base = employees.find((e) => e.id === empId) ?? null;
  const q = query.trim().toLowerCase();
  // Everyone who can work at one of these sites (or is not attached to any), whether or not they have a shift today.
  const results = useMemo(
    () => employees
      .filter((e) => e.status !== "deactivated" && (!e.siteIds.length || e.siteIds.some((id) => siteIds.includes(id))))
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q))
      .slice(0, 6),
    [employees, q, siteIds],
  );
  const siteOf = (e: Employee) => today.find((r) => r.empNo === e.id && siteIds.includes(r.site))?.site ?? e.siteIds.find((id) => siteIds.includes(id)) ?? "";
  // Today's shift of the person at the chosen site, when there is one: it supplies the usual times.
  const shiftAt = (empNo: string, at: string) => today.find((r) => r.empNo === empNo && r.site === at && r.sched.includes("–"));
  const shift = base ? shiftAt(base.id, site) : undefined;

  const pick = (e: Employee) => {
    const at = siteOf(e);
    const usual = shiftAt(e.id, at)?.sched.split("–");
    setEmpId(e.id);
    setSite(at);
    setQuery("");
    setSearchOpen(false);
    if (usual) { setTimeIn(usual[0]); setTimeOut(usual[1]); }
  };

  const noTimes = status !== "auto" && NO_TIMES.includes(status);
  // Dates are the site's: today in its zone, and the 30 days before it.
  const recordSite = site;
  const siteToday = recordSite ? todayOf(recordSite) : screenToday;
  const [minDate, maxDate] = windowOf(siteToday);
  const date = !picked ? siteToday : picked < minDate ? minDate : picked > maxDate ? maxDate : picked;
  const crossesMidnight = shift?.kind === "recurringN";
  const timeError = !noTimes && !!timeIn && !!timeOut && parseTime(timeOut) <= parseTime(timeIn) && !crossesMidnight;
  const inError = tried && !noTimes && !timeIn;

  const person = empId;
  const overlap = useMemo<AttendanceRecord | null>(() => {
    if (!person || !recordSite) return null;
    // A person is in one place at a time, so any site counts. Times are compared as instants, each in its own site's zone.
    /** [start, end) in ms of a span starting `from` on `day` at a site; an end not after the start runs into the next day. */
    const span = (day: string, from: string, to: string, siteId: string): [number, number] => {
      const tz = sites.find((s) => s.id === siteId)?.timezone || companyTz || "UTC";
      const start = Date.parse(instantOn(day, from, tz));
      const end = Date.parse(instantOn(parseTime(to) <= parseTime(from) ? addDaysIso(day, 1) : day, to, tz));
      return [start, end];
    };
    const [ns, ne] = span(date, timeIn || "00:00", timeOut || formatTime(parseTime(timeIn || "00:00") + 1), recordSite);
    const all = [...today.map(withDate), ...history];
    return (
      all
        .filter((r) => r.empNo === person && r.date === date && !(r.status === "scheduled" && !r.in))
        .find((r) => {
          if (!r.in || noTimes) return true; // a day off or an absence covers the whole day
          const [rs, re] = span(r.date, r.in, r.out || r.sched.split("–")[1] || formatTime(parseTime(r.in) + 1), r.site);
          return ns < re && rs < ne;
        }) ?? null
    );
  }, [person, date, recordSite, timeIn, timeOut, noTimes, today, history, sites, companyTz]);

  const sched = shift?.sched;
  const [ss, se] = sched?.split("–") ?? [];
  const auto: RecordStatus | null =
    !timeIn || noTimes ? null
    : ss && wrapDelta(parseTime(timeIn), parseTime(ss)) > 10 ? "late"
    : se && timeOut && wrapDelta(parseTime(timeOut), parseTime(se)) < -5 ? "early"
    : se && timeOut && wrapDelta(parseTime(timeOut), parseTime(se)) > 20 ? "overtime"
    : !timeOut && date < siteToday ? "missing"
    : "ontime";

  const errors = [!base || !recordSite, timeError, inError, !!overlap, !reason.trim()].filter(Boolean).length;

  const save = async () => {
    if (errors > 0 || !base) return setTried(true);
    const finalStatus: RecordStatus = status === "auto" ? (auto ?? "ontime") : status;
    try {
      await createRecord({
        employeeNo: base.id, siteId: recordSite, date, in: noTimes ? "" : timeIn, out: noTimes ? undefined : timeOut || undefined,
        status: status === "auto" ? undefined : finalStatus, reason: reason.trim(),
      });
    } catch (e) {
      return toast(e instanceof Error ? e.message : t("failed"), "bad");
    }
    toast(t("added", { name: base.name }));
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("title")}
      className="max-w-[560px]"
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={save} className={cn(overlap && "opacity-50")}>
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {tried && errors > 0 && (
          <div role="alert" className="flex items-center gap-2 rounded-[10px] bg-bad-bg px-3 py-2.5 text-[13px] font-medium text-bad">
            <TriangleAlert size={15} /> {t("summary", { count: errors })}
          </div>
        )}

        {/* Employee */}
        <div className="relative flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">{t("employee")}</span>
          {base ? (
            <div className="flex items-center gap-2.5 rounded-[9px] border border-border bg-surface-2 px-3 py-2">
              <Avatar name={base.name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{base.name}</div>
                <div className="text-[12px] text-text-3">
                  {[base.id, tJobs(jobKeyOf(base.title)), sched].filter(Boolean).join(" · ")}
                </div>
              </div>
              <button onClick={() => { setEmpId(null); setSearchOpen(true); }} className="border-0 bg-transparent text-[12.5px] font-medium text-accent">
                {t("change")}
              </button>
            </div>
          ) : (
            <>
              <label className={cn("flex h-[38px] items-center gap-2 rounded-[9px] border border-solid bg-surface px-3 text-text-3", tried ? "border-bad-dot" : "border-border-strong")}>
                <Search size={15} />
                <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }}
                  onFocus={() => setSearchOpen(true)}
                  placeholder={t("searchPlaceholder")}
                  aria-label={t("employee")}
                  className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-text outline-0"
                />
              </label>
              {searchOpen && (
                <ul className="absolute inset-x-0 top-[68px] z-10 m-0 max-h-[240px] list-none overflow-auto rounded-[10px] border border-border bg-surface p-0 shadow-pop">
                  {results.map((e) => (
                    <li key={e.id}>
                      <button
                        onClick={() => pick(e)}
                        className="flex w-full items-center gap-2.5 border-0 bg-transparent px-3 py-2 text-left hover:bg-hover"
                      >
                        <Avatar name={e.name} size={28} />
                        <span className="flex-1">
                          <span className="block text-[13.5px] font-medium text-text">{e.name}</span>
                          <span className="block text-[12px] text-text-3">
                            {[e.id, siteOf(e) && org.siteById(siteOf(e)).name].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                  {results.length === 0 && <li className="px-3 py-3 text-[13px] text-text-3">{t("noEmployees")}</li>}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t("site")}
            <select value={site} onChange={(e) => setSite(e.target.value)} className={cn(field, "border-border-strong")}>
              {!site && <option value="">{t("selectSite")}</option>}
              {siteIds.map((id) => (
                <option key={id} value={id}>
                  {org.siteById(id).name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t("date")}
            <input type="date" min={minDate} max={maxDate} value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, "border-border-strong")} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t("checkIn")}
            <input type="time" value={timeIn} disabled={noTimes} onChange={(e) => setTimeIn(e.target.value)} className={cn(field, "font-mono", inError || overlap ? "border-bad-dot" : "border-border-strong", noTimes && "bg-surface-2")} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t("checkOut")}
            <input type="time" value={timeOut} disabled={noTimes} onChange={(e) => setTimeOut(e.target.value)} className={cn(field, "font-mono", timeError || overlap ? "border-bad-dot" : "border-border-strong", noTimes && "bg-surface-2")} />
          </label>
        </div>
        {timeError && <span className="-mt-2 text-[12.5px] text-bad">{t("timeError")}</span>}

        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          {t("status")}
          <select value={status} onChange={(e) => setStatus(e.target.value as "auto" | RecordStatus)} className={cn(field, "border-border-strong")}>
            <option value="auto">{auto ? t("autoWith", { status: tStatus(auto) }) : t("auto")}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {tStatus(s)}
              </option>
            ))}
          </select>
          <span className="text-[12px] font-normal text-text-3">
            {noTimes ? t("noTimesHint") : [sched && t("scheduledHint", { sched }), shift && tKinds(shift.kind), status === "auto" && auto && t("willBe", { status: tStatus(auto).toLowerCase() })].filter(Boolean).join(" · ")}
          </span>
        </label>

        {overlap && (
          <div role="alert" className="flex flex-col gap-1 rounded-[10px] bg-bad-bg px-3 py-2.5 text-bad">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <TriangleAlert size={15} /> {t("overlapTitle")} <StatusChip status={overlap.status} className="ml-1" />
            </div>
            <div className="text-[12.5px]">
              {t("overlapDescription", { range: overlap.in ? `${overlap.in}–${overlap.out || "…"}` : tStatus(overlap.status), site: org.siteById(overlap.site).name, date: labelOfIso(date, locale, { day: "numeric", month: "long", year: "numeric" }) })}{" "}
              <a href="#" onClick={(e) => { e.preventDefault(); onClose(); onOpenRecord(overlap.id); }} className="font-medium text-inherit underline">
                {t("openExisting")}
              </a>
            </div>
          </div>
        )}

        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          <span>
            {t("reason")} <span className="text-bad">*</span>
          </span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder={t("reasonPlaceholder")}
            className={cn("resize-y rounded-[9px] border border-solid bg-surface p-2.5 text-[13.5px] font-normal text-text outline-none focus:border-accent", tried && !reason.trim() ? "border-bad-dot" : "border-border-strong")}
          />
          {tried && !reason.trim() && <span className="text-[12.5px] font-normal text-bad">{t("reasonError")}</span>}
        </label>

        <p className="m-0 rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] text-text-2">{t("audit", { actor })}</p>
      </div>
    </Modal>
  );
}

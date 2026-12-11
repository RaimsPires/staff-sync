import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useOrg } from "@/lib/org";
import { useSiteToday } from "@/lib/use-site-today";
import { formatDuration, parseTime, wrapDelta } from "@/lib/time";
import type { RecordDetail } from "@/services/attendance";
import type { AttendanceRecord, LatLng } from "@/types/domain";
import { methodOf, scheduleMinutes, type Method } from "./model";

type Tone = "ok" | "warn" | "bad" | "info" | "orange" | "violet" | "neutral";

export interface TimeRow {
  key: "checkIn" | "checkOut" | "worked";
  scheduled: string;
  actual: string;
  actualTone: "default" | "warn" | "bad" | "violet";
  diff: string;
  diffTone: Tone;
}
export interface Fact {
  key: string;
  value: string;
  tone: "default" | "bad" | "warn";
}
export interface TimelineEvent {
  time: string;
  label: string;
  detail: string;
  color: string;
}

/** Hours and minutes as "1h 05" or "20 min". */
export const formatSpan = (minutes: number): string => {
  const a = Math.abs(minutes);
  return a >= 60 ? `${Math.floor(a / 60)}h ${String(a % 60).padStart(2, "0")}` : `${a} min`;
};

/**
 * Everything the record drawer shows that is derived from a record: schedule differences,
 * location facts, map points and the event timeline. Pure data plus translated strings.
 */
export function useRecordView(record: AttendanceRecord | null, actor: string, detail: RecordDetail | null) {
  const org = useOrg();
  const t = useTranslations("Drawer");
  const tEvents = useTranslations("Drawer.events");
  const tStatus = useTranslations("Status");
  const tKinds = useTranslations("Drawer.kinds");
  const { todayOf } = useSiteToday([]);

  return useMemo(() => {
    if (!record) return null;
    const site = org.siteById(record.site);
    /** The record's date (`YYYY-MM-DD`, site-local). */
    const day = record.date;
    const isToday = day === todayOf(record.site);
    const outside = record.flag === "dist" && !record.cleared;
    const mock = record.flag === "mock" && !record.cleared;
    const method: Method = methodOf(record);
    const [startS, endS] = record.sched.split("–");
    const [start, end] = scheduleMinutes(record.sched);
    const planned = formatDuration(startS, endS);
    const inDelta = record.in ? wrapDelta(parseTime(record.in), start) : null;
    const outDelta = record.out ? wrapDelta(parseTime(record.out), end) : null;

    const inDiff: [string, Tone] =
      inDelta === null ? ["—", "neutral"] : inDelta > 10 ? [t("diff.late", { span: formatSpan(inDelta) }), "warn"] : inDelta < 0 ? [t("diff.early", { span: formatSpan(inDelta) }), "ok"] : [t("diff.onTime"), "ok"];
    const outDiff: [string, Tone] =
      outDelta === null
        ? record.in && isToday && record.status !== "missing"
          ? [t("diff.inProgress"), "info"]
          : record.status === "missing"
            ? [t("diff.missing"), "orange"]
            : ["—", "neutral"]
        : outDelta < -5 ? [t("diff.earlier", { span: formatSpan(outDelta) }), "warn"] : outDelta > 20 ? [`+${formatSpan(outDelta)}`, "violet"] : [t("diff.onTime"), "ok"];
    const workedDiff: [string, Tone] = record.worked && record.worked !== "—" && record.out ? [record.worked, "neutral"] : ["—", "neutral"];

    const times: TimeRow[] = [
      { key: "checkIn", scheduled: startS, actual: record.in || "—", actualTone: inDelta !== null && inDelta > 10 ? "warn" : outside || mock ? "bad" : "default", diff: inDiff[0], diffTone: inDiff[1] },
      { key: "checkOut", scheduled: endS, actual: record.out || "—", actualTone: outDelta !== null && outDelta < -5 ? "warn" : outDelta !== null && outDelta > 20 ? "violet" : "default", diff: outDiff[0], diffTone: outDiff[1] },
      { key: "worked", scheduled: planned, actual: record.out ? record.worked : "—", actualTone: "default", diff: workedDiff[0], diffTone: workedDiff[1] },
    ];

    const proxyBy = record.proxyBy ?? "";
    const insideLabel = (m: number) => `${Math.round(m)} m · ${t("inside")}`;
    const checkInDistance = !record.in || method === "admin" ? "" : outside ? `${record.dist} · ${t("outside")}` : detail?.distance != null ? insideLabel(detail.distance) : "";
    const accuracy = !record.in || method === "admin"
      ? ""
      : mock ? t("accuracy.suspicious") : method === "qr" ? t("accuracy.kiosk") : detail?.accuracy != null ? `±${Math.round(detail.accuracy)} m` : "";
    const methodLabel = method === "app" ? t("methodLong.app") : method === "proxy" ? (proxyBy ? t("methodLong.proxy", { name: proxyBy }) : t("methodLong.proxyUnknown")) : method === "qr" ? t("methodLong.qr") : method === "admin" ? t("methodLong.admin", { name: record.edit?.by || actor }) : "—";

    // Only what the record and the server actually hold; a fact with no value is left out.
    const facts: Fact[] = (
      [
        { key: "method", value: method ? methodLabel : "", tone: "default" },
        { key: "accuracy", value: accuracy, tone: mock ? "bad" : "default" },
        { key: "distanceIn", value: checkInDistance, tone: outside ? "bad" : "default" },
      ] as Fact[]
    ).filter((f) => f.value);

    const checkInPosition: LatLng | null = record.in && method !== "admin" ? (detail?.inPoint ?? null) : null;
    const checkOutPosition: LatLng | null = record.out && method !== "admin" ? (detail?.outPoint ?? null) : null;
    const inColor = outside || mock ? "#E5372A" : inDelta !== null && inDelta > 10 ? "#E59A00" : "#16A34A";

    const flagReason = record.flag === "dist" ? t("flag.distance", { distance: record.dist ?? "" }) : record.flag === "mock" ? t("flag.mock") : "";

    const events: TimelineEvent[] = [{ time: startS, label: tEvents("scheduledStart"), detail: tKinds(record.kind), color: "var(--neutral-dot)" }];
    if (record.in) {
      events.push({ time: record.in, label: tEvents("checkedIn", { method: method ? methodLabel : "" }), detail: outside || mock ? flagReason : checkInDistance, color: outside || mock ? "var(--bad-dot)" : inDelta !== null && inDelta > 10 ? "var(--warn-dot)" : "var(--ok-dot)" });
    }
    if (record.flag) events.push({ time: record.in, label: tEvents("flagged"), detail: flagReason, color: "var(--bad-dot)" });
    if (record.out) events.push({ time: record.out, label: tEvents("checkedOut"), detail: "", color: "var(--violet-dot)" });
    if (record.status === "missing") events.push({ time: endS, label: tEvents("noCheckOut"), detail: "", color: "var(--orange-dot)" });

    return {
      site, day, isToday, outside, mock, method, proxyBy, times, facts, events, flagReason,
      checkInPosition, checkOutPosition, inColor, checkInDistance,
      statusLabel: tStatus(record.fraud ? "fraud" : record.status),
      recordCode: `REC-${record.id}`,
    };
  }, [record, actor, detail, t, tEvents, tStatus, tKinds, org, todayOf]);
}

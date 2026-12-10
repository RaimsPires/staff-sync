import { TIMEZONES } from "@/data/settings";
import type { SettingsValues } from "@/types/settings";

export type ScalarKey = Exclude<keyof SettingsValues, "notif">;
export type SectionId = "company" | "attendance" | "leave" | "notif" | "integ" | "billing" | "danger";
export const SECTIONS: SectionId[] = ["company", "attendance", "leave", "notif", "integ", "billing", "danger"];

export interface Option { value: string; /** Literal label; otherwise the option is translated. */ label?: string }

export type FieldSpec =
  | { key: ScalarKey; kind: "text"; required?: boolean }
  | { key: ScalarKey; kind: "num"; min: number; max: number; unit: "min" | "m" | "hours" }
  | { key: ScalarKey; kind: "time" }
  | { key: ScalarKey; kind: "sel"; options: Option[] }
  | { key: ScalarKey; kind: "tog" };

export interface Group { id: string; fields: FieldSpec[] }

const opts = (...values: string[]): Option[] => values.map((value) => ({ value }));

export const GROUPS: Record<"company" | "attendance" | "leave", Group[]> = {
  company: [{
    id: "profile", fields: [
      { key: "name", kind: "text", required: true },
      { key: "tz", kind: "sel", options: TIMEZONES },
      { key: "lang", kind: "sel", options: [{ value: "en", label: "English" }, { value: "fr", label: "Français" }] },
    ],
  }],
  attendance: [
    { id: "punctuality", fields: [{ key: "grace", kind: "num", min: 0, max: 120, unit: "min" }, { key: "early", kind: "num", min: 0, max: 120, unit: "min" }] },
    { id: "checkout", fields: [{ key: "autoOut", kind: "time" }, { key: "miss", kind: "sel", options: opts("flag", "auto") }] },
    { id: "verification", fields: [{ key: "gps", kind: "num", min: 5, max: 500, unit: "m" }, { key: "mock", kind: "tog" }, { key: "selfie", kind: "tog" }, { key: "qr", kind: "tog" }, { key: "offline", kind: "tog" }, { key: "sync", kind: "num", min: 1, max: 168, unit: "hours" }] },
  ],
  leave: [{ id: "workflow", fields: [{ key: "wf", kind: "sel", options: opts("one", "two") }] }],
};

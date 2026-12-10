import type { NotifEvent, NotifRule, SettingsValues } from "@/types/settings";

export const NOTIF_EVENTS: NotifEvent[] = ["fraud", "noshow", "miss", "lvnew", "lvdec", "unc"];
export const NOTIF_CHANNELS = ["inApp", "push", "email", "sms"] as const;
export const NOTIF_ROLES = ["admin", "hr", "branch", "site", "employee"] as const;

const rule = (c: number[], r: number[]): NotifRule => ({
  channels: c.map(Boolean) as NotifRule["channels"], roles: r.map(Boolean) as NotifRule["roles"],
});

/** Neutral values the settings start from until `/company` and the settings sections have loaded. */
export const DEFAULT_SETTINGS: SettingsValues = {
  name: "", tz: "Europe/Paris", lang: "en",
  grace: 10, early: 5, autoOut: "23:59", miss: "flag", gps: 50, mock: true, selfie: false, qr: true, offline: true, sync: 24,
  wf: "one",
  notif: {
    fraud: rule([1, 1, 1, 0], [1, 0, 0, 1, 0]), noshow: rule([1, 1, 0, 0], [0, 0, 1, 1, 0]), miss: rule([1, 0, 1, 0], [0, 1, 1, 1, 0]),
    lvnew: rule([1, 1, 1, 0], [0, 1, 1, 0, 0]), lvdec: rule([1, 1, 1, 0], [0, 0, 0, 0, 1]), unc: rule([1, 1, 1, 1], [1, 0, 1, 1, 0]),
  },
};

export const TYPE_COLORS = ["#2F7DF0", "#7C5CE6", "#E07A2E", "#2F9E6B", "#D4A017", "#6F7A8B"] as const;

export const WEBHOOK_EVENTS = ["checkinFlagged", "checkinCreated", "leaveRequested", "leaveApproved", "employeeDeactivated"] as const;

export const TIMEZONES = [
  { value: "Europe/Paris", label: "Europe/Paris (UTC+1/+2)" }, { value: "Europe/London", label: "Europe/London (UTC+0/+1)" },
  { value: "Europe/Brussels", label: "Europe/Brussels (UTC+1/+2)" }, { value: "Europe/Madrid", label: "Europe/Madrid (UTC+1/+2)" },
];

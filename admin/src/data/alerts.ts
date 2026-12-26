export type AlertTab = "flagged" | "miss" | "uns" | "unc";
export type AlertReason = "geo" | "mock" | "acc" | "tamper" | "unas" | "dev" | "miss" | "uns" | "unc" | "offl";
export type Severity = "high" | "med" | "low";
export type AlertStatus = "open" | "approved" | "rejected";
export type RejectOutcome = "absent" | "invalid";

/** Translation key under `Alerts.roles`. */
export type AlertRole =
  | "machinist" | "forkliftOperator" | "cleaner" | "technician" | "electrician" | "driver" | "loader" | "welder"
  | "inspector" | "warehouseAgent" | "intervention";

export interface PreviousCheckIn {
  /** Days before today. */
  daysAgo: number;
  range: string;
  ok: boolean;
  note?: { kind: "outside"; meters: number } | { kind: "mock" };
}

export interface AlertNote {
  who: string;
  /** Free text such as "just now" or an ISO-like label. */
  when: string;
  text: string;
}

export interface AlertItem {
  id: string;
  tab: AlertTab;
  reason: AlertReason;
  /** Employee name ("—" when the alert has none). */
  name: string;
  role: AlertRole;
  site: string;
  /** Days before today, in the site's zone, when the alerts were loaded (drives the date filter). */
  days: number;
  /** When the alert was raised (ISO instant); its label's date is read in the site's zone. */
  createdAt?: string;
  time: string;
  /** "in 07:52" style label for missing check-outs. */
  isCheckInTime?: boolean;
  severity: Severity;
  status: AlertStatus;
  /** Distance from the site centre in meters. */
  distance: number;
  /** GPS accuracy in meters. */
  accuracy: number;
  device: string;
  registered: boolean;
  selfie: boolean;
  /** Short-lived link to the selfie, once the detail has been loaded. */
  selfieUrl?: string;
  flagCount: number;
  previous: PreviousCheckIn[];
  notes: AlertNote[];
  /** Who resolved it and the outcome, once resolved. */
  resolution?: { by: string; outcome?: RejectOutcome };
  /** Overrides the default iPhone device label. */
  deviceLabel?: string;
  /** Set on alerts that come from the API. */
  real?: true;
  employeeId?: string;
  title?: string;
  slot?: string;
  description?: string;
  resolutionNote?: string;
}

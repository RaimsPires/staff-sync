import type { Geofence, LatLng } from "./domain";

export interface ManagedSite {
  id: string;
  name: string;
  code: string;
  branchId: string;
  address: string;
  timezone: string;
  position: LatLng;
  geofence: Geofence;
  /** Manager names, for display. */
  managers: string[];
  /** Manager user ids, in the same order as `managers`: what the API takes. */
  managerIds: string[];
  phone: string;
  /** Employees assigned to the site. */
  employees: number;
  /** Today's headcount figures; the dashboard and attendance read them. */
  expected: number;
  present: number;
  late: number;
  absent: number;
  flagged: number;
  leave: number;
  requireSelfie: boolean;
  requireQr: boolean;
  registeredDeviceOnly: boolean;
  allowOffline: boolean;
  /** Minimum GPS accuracy in meters. */
  minAccuracy: number;
  active: boolean;
  hours: { start: string; end: string; breakMinutes: number };
}

export interface ManagedBranch {
  id: string;
  name: string;
  code: string;
  address: string;
  timezone: string;
  /** Holiday calendar of the branch (from `/holidays/calendars`), or none. */
  holidayCalendarId: string | null;
  /** Leave approval levels for the branch; null uses the company policy. */
  leaveLevels: 1 | 2 | null;
  /** Attendance rate this month, 0 for a branch without data. */
  rate: number;
  archived: boolean;
}

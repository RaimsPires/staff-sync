export type NotifEvent = "fraud" | "noshow" | "miss" | "lvnew" | "lvdec" | "unc";

export interface NotifRule {
  /** In-app, push, email, SMS. */
  channels: [boolean, boolean, boolean, boolean];
  /** Company admin, HR, branch manager, site manager, employee. */
  roles: [boolean, boolean, boolean, boolean, boolean];
}

export interface SettingsValues {
  name: string; tz: string; lang: "en" | "fr";
  grace: number; early: number; autoOut: string; miss: "flag" | "auto";
  gps: number; mock: boolean; selfie: boolean; qr: boolean; offline: boolean; sync: number;
  wf: "one" | "two";
  notif: Record<NotifEvent, NotifRule>;
}

export interface LeaveTypeDef {
  id: string;
  /** Built-in types show a translated name until someone renames them (null). */
  name: string | null;
  builtIn: boolean;
  color: string; paid: boolean; allowance: number; document: boolean; notice: number; half: boolean; carry: number;
}

export interface ApiKey { id: string; name: string; prefix: string; created: "seed" | "now" }
export interface Webhook { id: string; url: string; events: string[]; on: boolean }

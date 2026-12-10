"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { LockedHint, useLocked } from "@/components/load-lock";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/overlay";
import { PhoneField } from "@/components/ui/phone-field";
import { Switch } from "@/components/ui/switch";
import { SelectField, TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { JOB_TITLES } from "@/data/employees";
import { commonCountry, isValidPhone } from "@/lib/countries";
import { useOrg } from "@/lib/org";
import { canAccess } from "@/lib/permissions";
import { issueBadge } from "@/services/employee-profile";
import { cn } from "@/lib/utils";
import { useAccess } from "@/store/use-access";
import { useEmployees } from "@/store/employees";
import { useSeatLimit } from "@/store/plans";
import type { Contract, Employee, EmployeeDraft, JobTitle } from "@/types/employee";
import { nextEmployeeId } from "./model";

const CONTRACTS: Contract[] = ["cdi", "cdd", "interim", "intern", "part"];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface Form {
  first: string;
  last: string;
  idMode: "auto" | "manual";
  id: string;
  phone: string;
  email: string;
  branchId: string;
  title: JobTitle | "";
  startDate: string;
  contract: Contract;
  siteIds: string[];
  smartphone: boolean;
  selfie: Employee["selfie"];
  /** Send the sign-in details (a temporary password) when the person is created. */
  invite: boolean;
}


function initialForm(emp: Employee | null): Form {
  const [first = "", ...rest] = emp ? emp.name.split(" ") : [];
  return {
    first, last: rest.join(" "), idMode: emp ? "manual" : "auto", id: emp?.id ?? "", phone: emp && emp.phone !== "—" ? emp.phone : "", email: emp?.email ?? "",
    branchId: emp?.branchId ?? "", title: emp?.title ?? "", startDate: emp?.startDate ?? "", contract: emp?.contract ?? "cdi",
    siteIds: emp ? [...emp.siteIds] : [], smartphone: emp ? emp.app !== "none" : true, selfie: emp?.selfie ?? "inherit",
    invite: true,
  };
}

export function EmployeeFormDrawer({ open, employee, onClose }: { open: boolean; employee: Employee | null; onClose: () => void }) {
  const locked = useLocked("org");
  // Read the employee from the store, not the copy the caller captured, so a re-fill uses loaded data.
  const live = useEmployees((s) => (employee ? (s.employees.find((e) => e.id === employee.id) ?? employee) : null));
  // Remount per employee so a previous draft never leaks into the next one. // Keyed on the lock too: the form re-fills from the store when its data arrives, so it never unlocks holding values captured before the load.
  return open ? <FormBody key={`${employee?.id ?? "new"}-${locked}`} employee={live} onClose={onClose} /> : null;
}

function FormBody({ employee, onClose }: { employee: Employee | null; onClose: () => void }) {
  const org = useOrg();
  const t = useTranslations("Employees.form");
  const tTitles = useTranslations("Employees.titles");
  const canSeeUsers = canAccess(useAccess().perms, "users");
  const toast = useToast();
  const employees = useEmployees((s) => s.employees);
  // New numbers start on the country most of the company's numbers belong to.
  const phoneCountry = useMemo(() => commonCountry(employees.map((e) => e.phone)), [employees]);
  const upsert = useEmployees((s) => s.upsert);
  const [f, setF] = useState<Form>(() => initialForm(employee));
  /** A kiosk PIN the server just issued: shown once, in place of the form, until the user moves on. */
  const [issuedPin, setIssuedPin] = useState<{ name: string; pin: string; another: boolean } | null>(null);
  const [tried, setTried] = useState(false);
  const locked = useLocked("org");
  // The server's seat limit; unknown (billing not loaded or not permitted) means no limit banner.
  const seatLimit = useSeatLimit();

  const isAdd = !employee;
  const count = employees.length;
  const atLimit = isAdd && seatLimit !== null && count >= seatLimit;
  const left = seatLimit === null ? Infinity : seatLimit - count;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setF((x) => ({ ...x, [key]: value }));
  const taken = employees.filter((e) => e.id !== employee?.id).map((e) => e.id);
  // The app numbers new employees (the server stores the number it is sent), continuing from the real ones.
  const autoId = nextEmployeeId(employees.map((e) => e.id));
  const finalId = f.idMode === "auto" ? (employee?.id ?? autoId) : f.id.trim();

  const errors = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!f.first.trim()) e.first = "firstRequired";
    if (!f.last.trim()) e.last = "lastRequired";
    if (f.idMode === "manual") {
      if (!f.id.trim()) e.id = "idRequired";
      else if (taken.includes(f.id.trim())) e.id = "idTaken";
    }
    if (f.smartphone && !f.phone.trim() && !f.email.trim()) e.phone = "contactRequired";
    else if (f.phone.trim() && !isValidPhone(f.phone)) e.phone = "phoneInvalid";
    if (f.email && !EMAIL_RE.test(f.email)) e.email = "emailInvalid";
    if (!f.branchId) e.branchId = "branchRequired";
    if (!f.title) e.title = "titleRequired";
    if (!f.startDate) e.startDate = "startRequired";
    if (f.siteIds.length === 0) e.siteIds = "sitesRequired";
    return e;
  };
  const errs = tried ? errors() : {};
  const err = (k: string) => (errs[k] ? t(`errors.${errs[k]}`) : undefined);
  const errCount = Object.keys(errs).length;

  const save = async (another: boolean) => {
    if (locked) return;
    setTried(true);
    if (Object.keys(errors()).length > 0 || atLimit || f.title === "") return;
    const draft: EmployeeDraft = {
      id: finalId, name: `${f.first.trim()} ${f.last.trim()}`, branchId: f.branchId, siteIds: f.siteIds, title: f.title, phone: f.phone.trim(), email: f.email || undefined,
      smartphone: f.smartphone, invite: f.smartphone && f.invite, contract: f.contract, startDate: f.startDate, selfie: f.selfie,
    };
    let pin: string | undefined;
    try {
      pin = (await upsert(draft, employee?.id)).badgePin;
    } catch (e) {
      toast(e instanceof Error ? e.message : t("saveFailed"), "info");
      return;
    }
    toast(isAdd ? t("added", { name: draft.name }) + (draft.invite ? ` · ${t("inviteSent")}` : "") : t("updated", { name: draft.name }));
    // Switched off the app: the person now checks in at a kiosk, so give them a badge. The save above already stands.
    if (employee && employee.app !== "none" && !draft.smartphone) {
      try {
        pin = (await issueBadge(draft.id)).pin;
      } catch {
        toast(t("badgeFailed", { name: draft.name }), "bad");
      }
    }
    if (pin) setIssuedPin({ name: draft.name, pin, another });
    else finish(another);
  };
  const finish = (another: boolean) => {
    setIssuedPin(null);
    if (another) {
      setF(initialForm(null));
      setTried(false);
    } else onClose();
  };

  const toggleSite = (id: string) => set("siteIds", f.siteIds.includes(id) ? f.siteIds.filter((s) => s !== id) : [...f.siteIds, id]);
  const makeDefault = (id: string) => set("siteIds", [id, ...f.siteIds.filter((s) => s !== id)]);

  const heading = "m-0 mb-3 text-[13px] font-semibold uppercase tracking-wider text-text-3";
  const section = "flex flex-col gap-3.5 border-b border-border py-5 first:pt-0";

  return (
    <Drawer
      open
      // While a one-time PIN is on screen, closing goes through the same path as Done.
      onClose={issuedPin ? () => finish(issuedPin.another) : onClose}
      className="max-w-[620px]"
      title={
        <div>
          <div>{isAdd ? t("addTitle") : t("editTitle", { name: `${f.first} ${f.last}`.trim() })}</div>
          <div className="text-[12.5px] font-normal text-text-3">{isAdd ? t("addSubtitle") : t("editSubtitle")}</div>
        </div>
      }
      footer={
        issuedPin ? (
          <Button variant="primary" onClick={() => finish(issuedPin.another)}>
            {t("done")}
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>{t("cancel")}</Button>
            {isAdd && (
              <Button onClick={() => save(true)} disabled={locked || atLimit}>
                {t("saveAnother")}
              </Button>
            )}
            <Button variant="primary" onClick={() => save(false)} disabled={locked || atLimit}>
              {isAdd ? t("save") : t("saveChanges")}
            </Button>
          </>
        )
      }
    >
      {issuedPin ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-5">
          <div className="text-[13.5px] font-semibold">{issuedPin.name}</div>
          <div className="font-mono text-[15px] font-semibold">{t("pinShown", { pin: issuedPin.pin })}</div>
        </div>
      ) : (
        <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col border-0 p-0">
          <LockedHint locked={locked} className="mb-5" />
          {isAdd && seatLimit !== null && (atLimit || left <= 2) && (
            <div role="alert" className={cn("mb-5 flex items-start gap-2.5 rounded-[10px] px-3.5 py-3 text-[13px]", atLimit ? "bg-bad-bg text-bad" : "bg-warn-bg text-warn")}>
              <TriangleAlert size={16} className="mt-0.5 flex-none" />
              {atLimit ? t("planFull", { limit: seatLimit }) : t("planNear", { count: left, used: count, limit: seatLimit })}
            </div>
          )}
          {tried && errCount > 0 && (
            <div role="alert" className="mb-5 rounded-[10px] bg-bad-bg px-3.5 py-2.5 text-[13px] font-medium text-bad">
              {t("summary", { count: errCount })}
            </div>
          )}

          <section className={section}>
            <h3 className={heading}>{t("personal")}</h3>
            <div className="grid grid-cols-2 gap-3.5">
              <TextField label={`${t("first")} *`} value={f.first} onChange={(e) => set("first", e.target.value)} error={err("first")} />
              <TextField label={`${t("last")} *`} value={f.last} onChange={(e) => set("last", e.target.value)} error={err("last")} />
              <PhoneField label={f.smartphone ? `${t("phone")} *` : t("phone")} value={f.phone} onChange={(v) => set("phone", v)} error={err("phone")} defaultCountry={phoneCountry} />
              <TextField label={t("email")} type="email" placeholder="name@company.com" value={f.email} onChange={(e) => set("email", e.target.value)} error={err("email")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t("employeeId")}</span>
              <div className="flex gap-2">
                <div role="group" aria-label={t("employeeId")} className="flex flex-none gap-0.5 rounded-[9px] border border-border p-[3px]">
                  {(["auto", "manual"] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={f.idMode === m} onClick={() => set("idMode", m)} className={cn("h-8 rounded-md border-0 px-3 text-[12.5px] font-medium", f.idMode === m ? "bg-accent text-white" : "bg-transparent text-text-2")}>
                      {t(`idMode.${m}`)}
                    </button>
                  ))}
                </div>
                <input
                  aria-label={t("employeeId")}
                  value={f.idMode === "auto" ? (employee?.id ?? autoId) : f.id}
                  disabled={f.idMode === "auto"}
                  onChange={(e) => set("id", e.target.value)}
                  aria-invalid={!!err("id")}
                  className={cn("h-10 min-w-0 flex-1 rounded-[9px] border border-solid px-3 font-mono text-[14px] text-text outline-none focus:border-accent disabled:bg-surface-2", err("id") ? "border-bad-dot" : "border-border-strong")}
                />
              </div>
              {err("id") && <span className="text-[12.5px] text-bad">{err("id")}</span>}
            </div>
          </section>

          <section className={section}>
            <h3 className={heading}>{t("employment")}</h3>
            <div className="grid grid-cols-2 gap-3.5">
              <SelectField label={`${t("branch")} *`} value={f.branchId} onChange={(e) => set("branchId", e.target.value)} error={err("branchId")}>
                <option value="">{t("select")}</option>
                {org.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </SelectField>
              <SelectField label={`${t("jobTitle")} *`} value={f.title} onChange={(e) => set("title", e.target.value as JobTitle)} error={err("title")}>
                <option value="">{t("select")}</option>
                {JOB_TITLES.map((j) => (
                  <option key={j} value={j}>
                    {tTitles(j)}
                  </option>
                ))}
              </SelectField>
              <TextField label={`${t("startDate")} *`} type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} error={err("startDate")} />
              <SelectField label={t("contract")} value={f.contract} onChange={(e) => set("contract", e.target.value as Contract)}>
                {CONTRACTS.map((c) => (
                  <option key={c} value={c}>
                    {t(`contracts.${c}`)}
                  </option>
                ))}
              </SelectField>
            </div>
            <p className="m-0 text-[12.5px] text-text-3">
              {t.rich("accessElsewhere", {
                link: (chunks) =>
                  canSeeUsers ? (
                    // New tab, so unsaved edits in this form are kept.
                    <Link href="/users" target="_blank" rel="noopener noreferrer" className="text-accent">
                      {chunks}
                    </Link>
                  ) : (
                    chunks
                  ),
              })}
            </p>
          </section>

          <section className={section}>
            <h3 className={heading}>{t("sites")}</h3>
            <div className="flex flex-col gap-2">
              {org.sites.map((s) => {
                const on = f.siteIds.includes(s.id);
                const isDefault = f.siteIds[0] === s.id;
                return (
                  <div key={s.id} className={cn("flex items-center gap-3 rounded-[10px] border border-solid px-3 py-2.5", on ? "border-accent bg-accent-soft" : "border-border bg-surface")}>
                    <input type="checkbox" checked={on} onChange={() => toggleSite(s.id)} aria-label={s.name} className="m-0 size-4 accent-accent" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium">{s.name}</div>
                      <div className="text-[12px] text-text-3">{org.branches.find((b) => b.id === s.branchId)?.name}</div>
                    </div>
                    {on && (
                      <button type="button" onClick={() => makeDefault(s.id)} className={cn("h-7 rounded-md border border-solid px-2.5 text-[12px] font-medium", isDefault ? "border-accent bg-accent text-white" : "border-border-strong bg-surface text-text-2")}>
                        {t(isDefault ? "defaultSite" : "makeDefault")}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {err("siteIds") ? <span className="text-[12.5px] text-bad">{err("siteIds")}</span> : <span className="text-[12.5px] text-text-3">{f.siteIds.length ? t("sitesSummary", { count: f.siteIds.length, site: org.sites.find((s) => s.id === f.siteIds[0])?.name ?? "" }) : t("noSites")}</span>}
          </section>

          <section className={section}>
            <h3 className={heading}>{t("attendance")}</h3>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[13.5px] font-medium">{t("hasSmartphone")}</div>
                <div className="text-[12.5px] text-text-3">{t(f.smartphone ? "smartphoneOn" : "smartphoneOff")}</div>
              </div>
              <Switch checked={f.smartphone} onChange={(v) => set("smartphone", v)} label={t("hasSmartphone")} />
            </div>
            {!f.smartphone && (
              <div className="rounded-xl border border-border bg-surface-2 p-4 text-[12.5px] text-text-3">{t(isAdd || employee.app !== "none" ? "pinOnSave" : "badgeAfterSave")}</div>
            )}
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t("selfie")}</span>
              <div role="group" aria-label={t("selfie")} className="flex gap-0.5 self-start rounded-[9px] border border-border p-[3px]">
                {(["inherit", "on", "off"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={f.selfie === v} onClick={() => set("selfie", v)} className={cn("h-8 rounded-md border-0 px-3 text-[12.5px] font-medium", f.selfie === v ? "bg-accent text-white" : "bg-transparent text-text-2")}>
                    {t(`selfieModes.${v}`)}
                  </button>
                ))}
              </div>
              <span className="text-[12.5px] text-text-3">{t(`selfieHint.${f.selfie}`)}</span>
            </div>
          </section>

          <section className={section}>
            <h3 className={heading}>{t("leave")}</h3>
            <p className="m-0 text-[12.5px] text-text-3">{t("leaveElsewhere")}</p>
          </section>

          {f.smartphone && (
            <section className="flex flex-col gap-3 py-5 pb-0">
              <h3 className={heading}>{t("invitation")}</h3>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-medium">{t("sendDetails")}</div>
                  <div className="text-[12.5px] text-text-3">{f.email ? t("detailsByEmail", { value: f.email }) : f.phone.trim() ? t("detailsBySms", { value: f.phone }) : t("detailsNeedContact")}</div>
                </div>
                <Switch checked={f.invite} onChange={(v) => set("invite", v)} label={t("sendDetails")} />
              </div>
            </section>
          )}
        </fieldset>
      )}
    </Drawer>
  );
}

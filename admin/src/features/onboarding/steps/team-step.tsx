"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useOnboarding } from "../store";
import type { Person, TeamRole } from "../types";
import { useStepErrors } from "../use-step-errors";

const ROLES: TeamRole[] = ["employee", "site", "branch", "admin"];
const GRID = "grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_160px_36px] gap-2.5";
const cell =
  "h-[38px] min-w-0 rounded-[9px] border border-solid bg-surface px-2.5 text-[13.5px] text-text outline-none focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]";

export function TeamStep() {
  const t = useTranslations("Onboarding.team");
  const form = useOnboarding((s) => s.form);
  const set = useOnboarding((s) => s.set);
  const { raw, error } = useStepErrors(7);

  const updatePerson = (index: number, patch: Partial<Person>) =>
    set("people", form.people.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  const removePerson = (index: number) =>
    set("people", form.people.length > 1 ? form.people.filter((_, i) => i !== index) : [{ name: "", contact: "", role: "employee" }]);

  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface shadow-card">
      <div className="flex flex-col gap-2.5 px-6 py-5">
        <div className={cn(GRID, "text-[12px] font-medium text-text-3")}>
          <span>{t("fullName")}</span>
          <span>{t("contact")}</span>
          <span>{t("role")}</span>
          <span />
        </div>
        {form.people.map((p, i) => {
          const message = error(`p${i}`);
          const field = raw[`p${i}:field`];
          return (
            <div key={i} className="flex flex-col gap-1">
              <div className={GRID}>
                <input
                  value={p.name}
                  onChange={(e) => updatePerson(i, { name: e.target.value })}
                  placeholder={t("namePlaceholder")}
                  aria-label={t("fullName")}
                  aria-invalid={field === "name"}
                  className={cn(cell, field === "name" ? "border-bad-dot" : "border-border-strong")}
                />
                <input
                  value={p.contact}
                  onChange={(e) => updatePerson(i, { contact: e.target.value })}
                  placeholder={t("contactPlaceholder")}
                  aria-label={t("contact")}
                  aria-invalid={field === "contact"}
                  className={cn(cell, field === "contact" ? "border-bad-dot" : "border-border-strong")}
                />
                <select
                  value={p.role}
                  onChange={(e) => updatePerson(i, { role: e.target.value as TeamRole })}
                  aria-label={t("role")}
                  className={cn(cell, "border-border-strong px-2")}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`roles.${r}`)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => removePerson(i)}
                  title={t("remove")}
                  aria-label={t("remove")}
                  className="grid h-[38px] w-9 place-items-center rounded-[9px] border border-solid border-border bg-transparent text-text-3 hover:bg-bad-bg hover:text-bad"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              {message && <span className="text-[12.5px] text-bad">{message}</span>}
            </div>
          );
        })}
        <button
          onClick={() => set("people", [...form.people, { name: "", contact: "", role: "employee" }])}
          className="flex h-[34px] items-center gap-1.5 self-start rounded-[9px] border border-dashed border-border-strong bg-transparent px-3 text-[13px] font-medium text-accent"
        >
          <Plus size={14} /> {t("addAnother")}
        </button>
        <p className="mb-0 mt-1.5 text-[12.5px] text-text-3 text-pretty">{t("note")}</p>
        <p className="m-0 text-[12.5px] text-text-3 text-pretty">{t("csvLater")}</p>
      </div>
    </div>
  );
}

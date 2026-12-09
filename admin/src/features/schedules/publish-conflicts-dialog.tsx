"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { publishDespiteConflicts } from "@/services/schedule";
import { usePublishConflicts } from "@/store/publish-conflicts";

const KNOWN = ["OVERLAP", "ON_LEAVE", "HOLIDAY", "NOT_ASSIGNED_TO_SITE"];

/** Shown when the server found conflicts in the schedules being published. Nothing is published until the person confirms. */
export function PublishConflictsDialog() {
  const t = useTranslations("Schedules.publish.server");
  const format = useFormatter();
  const toast = useToast();
  const pending = usePublishConflicts((s) => s.pending);
  const clear = usePublishConflicts((s) => s.clear);
  if (!pending) return null;
  const go = () => { publishDespiteConflicts().then(() => toast(t("published")), (e: unknown) => toast(e instanceof Error ? e.message : t("failed"), "bad")); };
  return (
    <Modal open onClose={clear} title={t("title")} className="max-w-[520px]" footer={<><Button onClick={clear}>{t("cancel")}</Button><Button variant="primary" onClick={go}>{t("anyway")}</Button></>}>
      <p className="m-0 mb-3 text-[13px] text-text-2">{t("intro", { count: pending.conflicts.length })}</p>
      <ul className="m-0 flex max-h-[320px] list-none flex-col gap-2 overflow-auto p-0">
        {pending.conflicts.map((c, i) => (
          <li key={i} className="rounded-[10px] border border-border px-3 py-2 text-[13px]">
            <div className="font-medium">{c.employee || t("someone")} · {KNOWN.includes(c.code) ? t(`codes.${c.code}`) : c.detail}</div>
            <div className="text-[12px] text-text-3">{format.dateTime(new Date(c.startsAt), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

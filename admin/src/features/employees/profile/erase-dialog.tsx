"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { eraseEmployee } from "@/services/employee-profile";

/** Permanent erasure of a person's personal data; asks for the administrator's password again, as the server does. */
export function EraseEmployeeDialog({ id, name, open, onClose }: { id: string; name: string; open: boolean; onClose: () => void }) {
  const t = useTranslations("Employees.erase");
  const toast = useToast();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setPassword(""); onClose(); };
  const go = async () => {
    setBusy(true);
    try {
      await eraseEmployee(id, password);
    } catch (e) {
      setBusy(false);
      return toast(e instanceof Error ? e.message : t("failed"), "bad");
    }
    setBusy(false);
    toast(t("done", { name }));
    close();
    router.push("/employees");
  };
  return (
    <Modal open={open} onClose={close} title={t("title", { name })} className="max-w-[440px]"
      footer={<><Button onClick={close}>{t("cancel")}</Button><Button variant="danger" disabled={!password || busy} onClick={go}>{t("confirm")}</Button></>}>
      <p className="m-0 mb-3 text-[14px] text-text-2">{t("message")}</p>
      <TextField label={t("password")} hint={t("passwordHint")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </Modal>
  );
}

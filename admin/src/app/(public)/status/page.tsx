import { getTranslations } from "next-intl/server";
import { StatusCheck } from "@/features/legal/status-check";

export async function generateMetadata() {
  const t = await getTranslations("Legal");
  return { title: t("status.title") };
}

export default async function StatusPage() {
  const t = await getTranslations("Legal");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-tight text-text">{t("status.title")}</h1>
      <StatusCheck />
    </div>
  );
}

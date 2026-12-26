import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/error-state";

export default async function NotFound() {
  const t = await getTranslations("Errors");
  return <ErrorState title={t("notFoundTitle")} body={t("notFoundBody")} home={t("home")} />;
}

import { getTranslations } from "next-intl/server";
import { LegalArticle } from "@/features/legal/legal-article";

export async function generateMetadata() {
  const t = await getTranslations("Legal");
  return { title: t("terms.title") };
}

export default function TermsPage() {
  return <LegalArticle doc="terms" />;
}

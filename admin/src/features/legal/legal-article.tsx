import { getTranslations } from "next-intl/server";
import { billingEnabled } from "@/lib/launch-flags";
import { legalSections, type LegalSection } from "@/lib/legal";

/** Renders a long-form legal document (`Legal.terms` or `Legal.privacy`) with the draft line under its title. */
export async function LegalArticle({ doc }: { doc: "terms" | "privacy" }) {
  const t = await getTranslations("Legal");
  const sections = legalSections(t.raw(`${doc}.sections`) as LegalSection[], billingEnabled);

  return (
    <article className="text-[14.5px] leading-[1.65] text-text">
      <h1 className="m-0 text-[28px] font-semibold leading-tight tracking-tight">{t(`${doc}.title`)}</h1>
      <p className="mt-2 mb-0 text-[13px] text-text-3">{t("draftNote")}</p>

      {sections.map((s, i) => (
        <section key={s.heading} aria-labelledby={`${doc}-${i + 1}`} className="mt-8">
          <h2 id={`${doc}-${i + 1}`} className="m-0 text-[17px] font-semibold leading-snug">
            {i + 1}. {s.heading}
          </h2>
          {s.body.map((p) => (
            <p key={p} className="mt-3 mb-0 text-text-2 text-pretty">
              {p}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}

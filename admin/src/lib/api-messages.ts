export type ErrorLang = "en" | "fr";

/** Backend error codes whose message the app words itself (the server's own `detail` is English-only for these). */
const OWN_MESSAGES: Record<string, Record<ErrorLang, string>> = {
  PLAN_LIMIT: {
    en: "Your company has reached its employee limit. Please contact support to raise it.",
    fr: "Votre entreprise a atteint sa limite d’employés. Contactez le support pour la relever.",
  },
};

/** The user-facing text of a failed request: our own wording for a known code, else the server's `detail`, else the fallback. */
export function errorMessage(code: string, detail: unknown, lang: ErrorLang, fallback: string): string {
  const own = OWN_MESSAGES[code]?.[lang];
  if (own) return own;
  return typeof detail === "string" && detail ? detail : fallback;
}

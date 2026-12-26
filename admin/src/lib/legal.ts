/** A paragraph shown as is, or one that depends on whether billing is offered (`free` left out: nothing is shown). */
export type LegalParagraph = string | { billing: string; free?: string };

export interface LegalSection {
  heading: string;
  billingOnly?: boolean;
  body: LegalParagraph[];
}

/** The sections of a legal document as they read in this build: with billing off, nothing speaks of paying for StaffSync. */
export function legalSections(sections: LegalSection[], billing: boolean): { heading: string; body: string[] }[] {
  return sections
    .filter((s) => billing || !s.billingOnly)
    .map((s) => ({ heading: s.heading, body: s.body.map((p) => (typeof p === "string" ? p : billing ? p.billing : p.free)).filter((p): p is string => !!p) }));
}

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { legalSections } from "../src/lib/legal.ts";

const messages = (l) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "messages", `${l}.json`), "utf8")).Legal;
const text = (doc, locale, billing) => JSON.stringify(legalSections(messages(locale)[doc].sections, billing));

test("with billing off, neither legal page talks about billing or Stripe", () => {
  for (const locale of ["en", "fr"]) {
    for (const doc of ["terms", "privacy"]) assert.doesNotMatch(text(doc, locale, false), /stripe|billing|facturation|free trial|essai gratuit/i, `${doc} ${locale}`);
  }
});

test("with billing on, both do", () => {
  for (const doc of ["terms", "privacy"]) assert.match(text(doc, "en", true), /Stripe/);
  assert.equal(legalSections(messages("en").terms.sections, true).length, legalSections(messages("en").terms.sections, false).length + 1);
});

test("every paragraph is plain text once chosen", () => {
  for (const billing of [true, false]) {
    for (const s of legalSections(messages("en").privacy.sections, billing)) assert.ok(s.body.every((p) => typeof p === "string"));
  }
});

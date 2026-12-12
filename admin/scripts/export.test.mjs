// Checks that the Excel export is a valid .xlsx that reads back with the same rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildXlsx } from "../src/lib/export.ts";

async function readBack(bytes) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  return wb;
}
const rowsOf = (ws) => {
  const out = [];
  ws.eachRow({ includeEmpty: false }, (row) => out.push(row.values.slice(1)));
  return out;
};

test("an accented table round-trips through .xlsx", async () => {
  const table = [["Nom", "Prénom", "Heures"], ["Ndzié", "Hélène", 7.5], ["Tchoupé", "Éloïse", 8]];
  const wb = await readBack(await buildXlsx("Présences", table));
  assert.equal(wb.worksheets.length, 1);
  assert.equal(wb.worksheets[0].name, "Présences");
  assert.deepEqual(rowsOf(wb.worksheets[0]), table);
});

test("a table with only the header row still gives a valid file", async () => {
  const wb = await readBack(await buildXlsx("Vide", [["A", "B"]]));
  assert.deepEqual(rowsOf(wb.worksheets[0]), [["A", "B"]]);
});

test("a completely empty table gives a valid file and long sheet names are cut to 31", async () => {
  const wb = await readBack(await buildXlsx("x".repeat(40), []));
  assert.equal(wb.worksheets[0].name.length, 31);
});

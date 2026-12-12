import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { openAs } from "../helpers";

// The real browser path: the click builds the .xlsx with exceljs in the page, the browser downloads it, and Node reads it back.
test("the attendance Excel export downloads a readable .xlsx", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAs(page, "/attendance", "Attendance records");
  await expect(page.getByText(/^[1-9]\d* records? ·/)).toBeVisible(); // the list has loaded
  await page.getByRole("button", { name: /^Export/ }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel (.xlsx)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const path = await download.path();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.worksheets[0];
  expect(ws.rowCount).toBeGreaterThanOrEqual(2); // the header and at least one record
  expect(ws.getRow(1).cellCount).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

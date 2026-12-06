/**
 * CSV files for data export (F28), written to open cleanly in Excel and
 * Google Sheets: a byte-order mark so Amharic shows correctly, Windows line
 * endings, and quoting where needed.
 */

export type CsvValue = string | number | null | undefined;

/**
 * One cell. A cell that starts like a formula (= + - @, or a tab or carriage
 * return) is prefixed with an apostrophe, so a spreadsheet shows it as text
 * instead of running something a customer typed into her name.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: CsvValue[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Santim as birr with two decimals, for a spreadsheet to add up: 80000 becomes "800.00". */
export function birr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "";
  return (amount / 100).toFixed(2);
}

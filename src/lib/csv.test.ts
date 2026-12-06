import { describe, expect, it } from "vitest";
import { birr, csvCell, toCsv } from "./csv";

describe("CSV export format", () => {
  it("quotes only where needed", () => {
    expect(csvCell("Tigist")).toBe("Tigist");
    expect(csvCell("Bole, near Edna Mall")).toBe('"Bole, near Edna Mall"');
    expect(csvCell('She said "gentle"')).toBe('"She said ""gentle"""');
    expect(csvCell("line one\nline two")).toBe('"line one\nline two"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
  });

  it("stops a cell from running as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+251911223344")).toBe("'+251911223344");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell("@sum")).toBe("'@sum");
    // Numbers we write ourselves are left alone.
    expect(csvCell(-5)).toBe("-5");
  });

  it("starts with a byte-order mark and uses Windows line endings", () => {
    const text = toCsv(["name", "phone"], [["ሰላም", "0911"]]);
    expect(text.startsWith("﻿name,phone\r\n")).toBe(true);
    expect(text.endsWith("ሰላም,0911\r\n")).toBe(true);
  });

  it("writes money as birr with two decimals", () => {
    expect(birr(80_000)).toBe("800.00");
    expect(birr(125_050)).toBe("1250.50");
    expect(birr(null)).toBe("");
  });
});

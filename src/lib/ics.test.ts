import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, foldLine } from "./ics";

const now = new Date("2026-12-06T09:00:00Z");

describe("calendar feed format", () => {
  it("writes events in UTC with Windows line endings", () => {
    const text = buildCalendar({
      name: "Hana's bookings",
      now,
      events: [
        {
          uid: "abc@book",
          start: new Date("2026-12-08T06:00:00Z"),
          end: new Date("2026-12-08T07:00:00Z"),
          summary: "Braids: Tigist",
          location: "Bole, near Edna Mall",
          status: "TENTATIVE",
        },
      ],
    });
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text).toContain("\r\nDTSTART:20261208T060000Z\r\n");
    expect(text).toContain("\r\nDTEND:20261208T070000Z\r\n");
    expect(text).toContain("\r\nLOCATION:Bole\\, near Edna Mall\r\n");
    expect(text).toContain("\r\nSTATUS:TENTATIVE\r\n");
    expect(text).toContain("X-WR-CALNAME:Hana's bookings");
    expect(text.split("\r\n").every((line) => !line.includes("\n"))).toBe(true);
  });

  it("escapes the characters calendar text reserves", () => {
    expect(escapeText("a;b,c\\d\nnext")).toBe("a\\;b\\,c\\\\d\\nnext");
  });

  it("folds long lines at 75 bytes without splitting a letter", () => {
    const amharic = "SUMMARY:" + "ሰላም".repeat(40);
    const folded = foldLine(amharic);
    const encoder = new TextEncoder();
    for (const line of folded.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    // Unfolding gives the original back.
    expect(folded.replace(/\r\n /g, "")).toBe(amharic);
    expect(foldLine("short")).toBe("short");
  });
});

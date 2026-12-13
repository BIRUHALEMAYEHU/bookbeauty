import { describe, expect, it } from "vitest";
import { directionsUrl, parsePin, parseSocialUsername, socialUrl } from "./links";

describe("parseSocialUsername", () => {
  it("accepts a username with or without the @", () => {
    expect(parseSocialUsername("@Hiwot.Beauty", "instagram")).toBe("hiwot.beauty");
    expect(parseSocialUsername(" hiwot_beauty ", "tiktok")).toBe("hiwot_beauty");
  });

  it("takes the username out of a profile link", () => {
    expect(parseSocialUsername("https://www.instagram.com/hiwot.beauty/?hl=en", "instagram")).toBe("hiwot.beauty");
    expect(parseSocialUsername("tiktok.com/@hiwot.beauty", "tiktok")).toBe("hiwot.beauty");
  });

  it("treats empty as none and rejects anything else", () => {
    expect(parseSocialUsername("  ", "instagram")).toBeNull();
    expect(parseSocialUsername("hiwot beauty", "instagram")).toBe("invalid");
    expect(parseSocialUsername("https://example.com/x", "instagram")).toBe("invalid");
  });

  it("builds the profile links", () => {
    expect(socialUrl("instagram", "hiwot")).toBe("https://www.instagram.com/hiwot/");
    expect(socialUrl("tiktok", "hiwot")).toBe("https://www.tiktok.com/@hiwot");
  });
});

describe("parsePin", () => {
  it("reads plain numbers", () => {
    expect(parsePin("9.0105, 38.7613")).toEqual({ latitude: 9.0105, longitude: 38.7613 });
  });

  it("reads Google Maps links that carry the numbers", () => {
    expect(parsePin("https://www.google.com/maps/place/Edna+Mall/@9.0001,38.7802,17z")).toEqual({
      latitude: 9.0001,
      longitude: 38.7802,
    });
    expect(parsePin("https://maps.google.com/?q=9.01,38.76")).toEqual({ latitude: 9.01, longitude: 38.76 });
    expect(parsePin("https://www.google.com/maps/place/X/data=!3d9.0123!4d38.7654")).toEqual({
      latitude: 9.0123,
      longitude: 38.7654,
    });
  });

  it("explains short links and refuses the rest", () => {
    expect(parsePin("https://maps.app.goo.gl/abc123")).toBe("short_link");
    expect(parsePin("Bole, near Edna Mall")).toBe("invalid");
    expect(parsePin("95, 38")).toBe("invalid");
    expect(parsePin("")).toBeNull();
  });
});

describe("directionsUrl", () => {
  it("prefers the pin, then the address", () => {
    expect(directionsUrl({ latitude: 9.01, longitude: 38.76, addressText: "Bole" })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=9.01,38.76",
    );
    expect(directionsUrl({ latitude: null, longitude: null, addressText: "Bole Road" })).toBe(
      "https://www.google.com/maps/search/?api=1&query=Bole%20Road",
    );
    expect(directionsUrl({ latitude: null, longitude: null, addressText: null })).toBeNull();
  });
});

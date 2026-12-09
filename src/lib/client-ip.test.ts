import { describe, expect, it } from "vitest";
import { clientIp, isCloudflare } from "./client-ip";

// Real-looking addresses: a visitor in Addis, and two Cloudflare servers.
const VISITOR = "196.188.10.20";
const CF_V4 = "162.158.1.2";
const CF_V6 = "2a06:98c0:3600::103";

describe("the visitor's real address", () => {
  it("is the address Cloudflare saw, not what the visitor wrote at the start", () => {
    // The visitor sent a fake address; Cloudflare added her real one; Render added Cloudflare's.
    expect(clientIp(`1.2.3.4, ${VISITOR}, ${CF_V4}`)).toBe(VISITOR);
    expect(clientIp(`${VISITOR}, ${CF_V6}`)).toBe(VISITOR);
  });

  it("cannot be faked by changing the start of the list", () => {
    for (const fake of ["9.9.9.9", "10.0.0.1, 8.8.8.8", CF_V4]) {
      expect(clientIp(`${fake}, ${VISITOR}, ${CF_V4}`)).toBe(VISITOR);
    }
  });

  it("is the connecting address when someone skips Cloudflare and connects directly", () => {
    // Even with Cloudflare-looking entries in front, the last one is the attacker's own.
    expect(clientIp(`${VISITOR}, ${CF_V4}, 45.33.12.9`)).toBe("45.33.12.9");
  });

  it("copes with ports, IPv6 brackets, spaces and nothing at all", () => {
    expect(clientIp(`${VISITOR}:5000, [${CF_V6}]:443`)).toBe(VISITOR);
    expect(clientIp("  2001:db8::7  ")).toBe("2001:db8::7");
    expect(clientIp("")).toBe("");
    expect(clientIp(null)).toBe("");
  });
});

describe("Cloudflare's servers", () => {
  it("are recognised by their published ranges, and others are not", () => {
    expect(isCloudflare("104.16.0.1")).toBe(true);
    expect(isCloudflare("172.71.255.255")).toBe(true);
    expect(isCloudflare("2606:4700:10::6816:1")).toBe(true);
    expect(isCloudflare(VISITOR)).toBe(false);
    expect(isCloudflare("172.72.0.1")).toBe(false);
    expect(isCloudflare("2001:db8::1")).toBe(false);
    expect(isCloudflare("not an address")).toBe(false);
  });
});

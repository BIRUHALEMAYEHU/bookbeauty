/**
 * The visitor's real IP address, for rate limits (F07) and the activity log.
 *
 * X-Forwarded-For is a list. A visitor can put anything at its start, so the
 * first entry proves nothing. Each proxy we pass through adds the address
 * that connected to it at the end: Cloudflare adds the visitor, then our
 * host (Render) adds Cloudflare. So read from the end and step back over
 * Cloudflare's own servers; the first address that is not Cloudflare's is
 * the visitor. Someone who bypasses Cloudflare and connects to the host
 * directly gets their own address added last, so they cannot pose as anyone.
 *
 * Assumes the host adds the connecting address to the list (Render does);
 * without that, the last entry would be whatever the visitor sent.
 */

/** Cloudflare's published server ranges (cloudflare.com/ips). */
const CLOUDFLARE_V4 = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];
const CLOUDFLARE_V6 = [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

/** An IPv4 address as a 32-bit number, or null. */
function v4(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

/** An IPv6 address as eight 16-bit numbers, or null. Handles "::" shortening. */
function v6(address: string): number[] | null {
  const halves = address.toLowerCase().split("::");
  if (halves.length > 2) return null;
  const read = (text: string) => (text ? text.split(":") : []);
  const head = read(halves[0]!);
  const tail = halves.length === 2 ? read(halves[1]!) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

function inV4(address: number, cidr: string) {
  const [base, bits] = cidr.split("/") as [string, string];
  const size = 2 ** (32 - Number(bits));
  return Math.floor(address / size) === Math.floor(v4(base)! / size);
}

function inV6(address: number[], cidr: string) {
  const [base, bits] = cidr.split("/") as [string, string];
  const network = v6(base)!;
  let remaining = Number(bits);
  for (let index = 0; index < 8 && remaining > 0; index++) {
    const take = Math.min(16, remaining);
    const shift = 16 - take;
    if (address[index]! >> shift !== network[index]! >> shift) return false;
    remaining -= take;
  }
  return true;
}

/** Strips a port and IPv6 brackets: "[2606:4700::1]:443" or "1.2.3.4:80". */
function bare(entry: string) {
  const text = entry.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(text);
  if (bracketed) return bracketed[1]!;
  const withPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(text);
  return withPort ? withPort[1]! : text;
}

export function isCloudflare(entry: string): boolean {
  const address = bare(entry);
  const four = v4(address);
  if (four !== null) return CLOUDFLARE_V4.some((cidr) => inV4(four, cidr));
  const six = v6(address);
  return six !== null && CLOUDFLARE_V6.some((cidr) => inV6(six, cidr));
}

/** The visitor's address from the request's X-Forwarded-For, or "" when there is none. */
export function clientIp(forwardedFor: string | null | undefined): string {
  const chain = (forwardedFor ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  let index = chain.length - 1;
  while (index > 0 && isCloudflare(chain[index]!)) index--;
  return index >= 0 ? bare(chain[index]!) : "";
}

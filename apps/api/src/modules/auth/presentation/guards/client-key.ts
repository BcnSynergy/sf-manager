import { isIP } from 'node:net';

// design.md Decision 3. Every request whose client IP is missing or
// unparsable shares this one bucket: still counted and limited, never an
// error, and a client cannot mint buckets with arbitrary strings.
export const UNRESOLVED_CLIENT_KEY = 'unresolved';

// Expands a well-formed (isIP === 6, zone id already stripped) IPv6 address
// into its eight 16-bit groups.
function expandIpv6(address: string): number[] {
  let text = address;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    const [a, b, c, d] = tail.split('.').map(Number);
    text =
      text.slice(0, lastColon + 1) +
      ((a << 8) | b).toString(16) +
      ':' +
      ((c << 8) | d).toString(16);
  }
  const [head, rest] = text.split('::');
  const headGroups = head === '' ? [] : head.split(':');
  const restGroups = rest === undefined || rest === '' ? [] : rest.split(':');
  const fill =
    rest === undefined ? 0 : 8 - headGroups.length - restGroups.length;
  return [
    ...headGroups,
    ...new Array<string>(fill).fill('0'),
    ...restGroups,
  ].map((group) => parseInt(group, 16));
}

// True when the last 32 bits of the address are an embedded IPv4 address:
// IPv4-mapped (::ffff:0:0/96), IPv4-compatible (::/96, deprecated but still
// accepted by isIP) and the NAT64 well-known prefix (64:ff9b::/96, RFC 6052).
// Without the last two, every client behind one NAT64 translator would share
// one /64 key (EN-5). `::` and `::1` are not IPv4-compatible: an embedded
// address must not start with 0.0, so they stay IPv6.
function embedsIpv4(groups: number[]): boolean {
  const upperZero = groups.slice(2, 5).every((group) => group === 0);
  if (!upperZero) {
    return false;
  }
  if (groups[0] === 0 && groups[1] === 0) {
    return groups[5] === 0xffff || (groups[5] === 0 && groups[6] !== 0);
  }
  return groups[0] === 0x64 && groups[1] === 0xff9b && groups[5] === 0;
}

// Maps the resolved client IP (req.ip) to the rate-limit client key: IPv4 as
// is, an IPv6 address that embeds an IPv4 address as that IPv4, any other
// IPv6 as its canonical /64.
export function toClientKey(ip: unknown): string {
  if (typeof ip !== 'string' || ip === '') {
    return UNRESOLVED_CLIENT_KEY;
  }
  const address = ip.split('%')[0];
  const family = isIP(address);
  if (family === 4) {
    return address;
  }
  if (family !== 6) {
    return UNRESOLVED_CLIENT_KEY;
  }
  const groups = expandIpv6(address);
  if (embedsIpv4(groups)) {
    return [
      groups[6] >> 8,
      groups[6] & 0xff,
      groups[7] >> 8,
      groups[7] & 0xff,
    ].join('.');
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`;
}

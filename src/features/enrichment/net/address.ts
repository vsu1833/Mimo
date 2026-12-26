import { BlockList, isIP } from "node:net";

/**
 * Addresses the server must never connect to when fetching a link: private
 * networks, loopback, link-local (including cloud metadata at 169.254.169.254),
 * carrier-grade NAT, documentation, multicast and reserved ranges, and IPv6
 * forms that embed an IPv4 address.
 */
// Separate lists: Node's BlockList matches IPv4 addresses against IPv6 rules
// as IPv4-mapped addresses, so one shared list would let "::ffff:0:0/96"
// block every IPv4 address.
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedV4.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  blockedV6.addSubnet(network, prefix, "ipv6");
}

/** True only for a public, routable unicast address. */
export function isPublicAddress(address: string) {
  const version = isIP(address);
  if (version === 4) return !blockedV4.check(address, "ipv4");
  if (version === 6) return !blockedV6.check(address, "ipv6");
  return false;
}

/** Host names that only make sense inside a private network. */
export function isInternalHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    host === "localhost" ||
    !host.includes(".") ||
    /\.(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)$/.test(host)
  );
}

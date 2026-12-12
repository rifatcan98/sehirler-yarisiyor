import os from 'node:os';

function isPrivateIPv4(address) {
  return (
    /^10\./.test(address) ||
    /^192\.168\./.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  );
}

/**
 * IPv4 addresses a phone on the same Wi-Fi can use to reach this computer,
 * home-network ranges (192.168.x, 10.x, 172.16–31.x) first. Loopback,
 * link-local (169.254.x) and IPv6 addresses are skipped.
 */
export function getLanAddresses(interfaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, entries] of Object.entries(interfaces || {})) {
    for (const entry of entries || []) {
      const isV4 = entry?.family === 'IPv4' || entry?.family === 4;
      if (!isV4 || entry.internal || !entry.address || entry.address.startsWith('169.254.')) continue;
      if (found.some((item) => item.address === entry.address)) continue;
      found.push({ name, address: entry.address, private: isPrivateIPv4(entry.address) });
    }
  }
  return found.sort((a, b) => Number(b.private) - Number(a.private));
}

/** Link that opens the phone broadcast mode on a base address. */
export function buildPhoneUrl(baseUrl) {
  return `${String(baseUrl || '').replace(/\/+$/, '')}/?phone=1`;
}

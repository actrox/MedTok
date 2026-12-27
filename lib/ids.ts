/** UUID v4 with a fallback for older WebViews. */
export function newId(prefix?: string): string {
  const cryptoApi =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  let value: string;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    value = cryptoApi.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
      cryptoApi.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    value = `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
      .slice(6, 8)
      .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  return prefix ? `${prefix}-${value.slice(0, 8)}` : value;
}

/** Short random hex seed used for generating reproducible ABG instances. */
export function newSeed(length = 12): string {
  const chars = "0123456789abcdef";
  const cryptoApi =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  let out = "";
  if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
    const bytes = new Uint8Array(length);
    cryptoApi.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) out += chars[bytes[i] % chars.length];
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

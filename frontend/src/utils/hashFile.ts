// SHA-256 of a file, in the browser, with the built-in Web Crypto API (no upload, no dependency).
// The result is the bytes32 the contract stores: "0x" + 64 lower-case hex characters.
export type Bytes32 = `0x${string}`;

export async function computeFileSha256(file: Blob): Promise<Bytes32> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hex = Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, "0")).join("");
  return `0x${hex}`;
}

const BYTES32 = /^0x[0-9a-f]{64}$/;

/** Accepts a pasted hash with or without 0x, any case, surrounding spaces. Returns null if it isn't 32 bytes of hex. */
export function normalizeHash(input: string): Bytes32 | null {
  const trimmed = input.trim().toLowerCase();
  const withPrefix = trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
  return BYTES32.test(withPrefix) ? (withPrefix as Bytes32) : null;
}

export const isZeroHash = (h: string) => /^0x0{64}$/.test(h);

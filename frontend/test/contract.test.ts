import { describe, expect, it } from "vitest";
import { contractInterface, explainError } from "../src/lib/contract";
import { computeFileSha256, normalizeHash } from "../src/utils/hashFile";

const HASH = "0x" + "ab".repeat(32);

describe("explainError", () => {
  it("decodes our custom errors into friendly messages", () => {
    const data = contractInterface.encodeErrorResult("CertificateAlreadyRevoked", [HASH]);
    expect(explainError({ data })).toBe("This certificate is already revoked.");
    expect(explainError({ info: { error: { data: contractInterface.encodeErrorResult("NotAuthorizedIssuer", []) } } })).toMatch(/isn't an authorized issuer/);
  });
  it("detects a wallet rejection", () => {
    expect(explainError({ code: "ACTION_REJECTED" })).toBe("You rejected the request in your wallet.");
    expect(explainError({ code: 4001 })).toBe("You rejected the request in your wallet.");
  });
  it("falls back to the RPC message", () => {
    expect(explainError({ shortMessage: "network error" })).toBe("network error");
  });
});

describe("computeFileSha256", () => {
  it("returns the standard SHA-256 as a 0x-prefixed bytes32", async () => {
    // SHA-256("abc") from FIPS 180-2
    expect(await computeFileSha256(new Blob(["abc"]))).toBe("0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("changes completely when one character changes (tamper detection)", async () => {
    const a = await computeFileSha256(new Blob(["Certificate: Ali Khan"]));
    const b = await computeFileSha256(new Blob(["Certificate: Ali KhaN"]));
    expect(a).not.toBe(b);
  });
});

describe("normalizeHash", () => {
  it("accepts 64 hex chars with or without 0x, any case", () => {
    expect(normalizeHash("  " + HASH.toUpperCase().replace("0X", "0x") + " ")).toBe(HASH);
    expect(normalizeHash(HASH.slice(2))).toBe(HASH);
  });
  it("rejects anything that isn't 32 bytes of hex", () => {
    expect(normalizeHash("0x1234")).toBeNull();
    expect(normalizeHash("0x" + "zz".repeat(32))).toBeNull();
  });
});

import { contractInterface, type RawLog } from "../lib/chain.ts";

export type AppEvent =
  | { name: "IssuerAuthorizationUpdated"; args: { issuer: string; authorized: boolean } }
  | { name: "CertificateIssued"; args: { certHash: string; issuer: string; recipientName: string; courseTitle: string; issuedAt: number } }
  | { name: "CertificateRevoked"; args: { certHash: string; revokedBy: string; revokedAt: number } };

export type DecodedLog = AppEvent & {
  id: string; // `${txHash}:${logIndex}`
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  txHash: string;
  logIndex: number;
};

/** Decode one of OUR three events; returns null for anything else. */
export function decodeLog(log: RawLog, blockTimestamp: number): DecodedLog | null {
  let parsed;
  try {
    parsed = contractInterface.parseLog({ topics: log.topics, data: log.data });
  } catch {
    return null;
  }
  if (!parsed) return null;

  const base = {
    id: `${log.transactionHash.toLowerCase()}:${log.logIndex}`,
    blockNumber: log.blockNumber,
    blockHash: log.blockHash.toLowerCase(),
    blockTimestamp,
    txHash: log.transactionHash.toLowerCase(),
    logIndex: log.logIndex,
  };
  // Rules: addresses and hashes in lower case; timestamps (seconds) fit safely in a JS number.
  const a = parsed.args;
  switch (parsed.name) {
    case "IssuerAuthorizationUpdated":
      return { ...base, name: "IssuerAuthorizationUpdated", args: { issuer: String(a.issuer).toLowerCase(), authorized: Boolean(a.authorized) } };
    case "CertificateIssued":
      return {
        ...base,
        name: "CertificateIssued",
        args: {
          certHash: String(a.certHash).toLowerCase(),
          issuer: String(a.issuer).toLowerCase(),
          recipientName: String(a.recipientName),
          courseTitle: String(a.courseTitle),
          issuedAt: Number(a.issuedAt),
        },
      };
    case "CertificateRevoked":
      return {
        ...base,
        name: "CertificateRevoked",
        args: { certHash: String(a.certHash).toLowerCase(), revokedBy: String(a.revokedBy).toLowerCase(), revokedAt: Number(a.revokedAt) },
      };
    default:
      return null;
  }
}

// Types of the backend API responses (keep in sync with backend/src/api).
export type CertificateStatus = "valid" | "revoked";

export interface Certificate {
  certHash: string;
  issuer: string;
  recipientName: string;
  courseTitle: string;
  issuedAt: string;
  txHash: string;
  blockNumber: number;
  /** false = seen via the webhook, not yet CONFIRMATIONS blocks deep */
  confirmed: boolean;
  status: CertificateStatus;
  revoked: boolean;
  revokedBy: string | null;
  revokedAt: string | null;
  revokeTxHash: string | null;
}

/** GET /api/certificates/:hash  (the 404 body is a normal answer here: "no such certificate") */
export type CertificateLookup = { found: true; valid: boolean; certificate: Certificate } | { found: false; valid: false; certHash: string };

export interface CertificateFilters {
  status?: CertificateStatus;
  issuer?: string;
  search?: string;
}

export interface IssuerInfo {
  address: string;
  authorized: boolean;
  isOwner: boolean;
  owner: string | null;
}

export interface IssuerListItem {
  address: string;
  authorized: boolean;
  isOwner: boolean;
  confirmed: boolean;
}

export interface Stats {
  totalIssued: number;
  activeValid: number;
  totalRevoked: number;
  authorizedIssuersCount: number;
  chainId: number;
  contract: string;
  sync: { lastConfirmedBlock: number; chainHead: number | null; lagBlocks: number | null; webhookEnabled: boolean };
}

export interface HashFileResult {
  certHash: string;
  fileName: string;
  sizeBytes: number;
}

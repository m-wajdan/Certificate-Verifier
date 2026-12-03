// The answer to "is this the certificate that was issued?", stamped like a registrar's seal.
import { useId, type ReactNode } from "react";
import type { OnChainRecord } from "../lib/contract";
import type { Certificate } from "../lib/types";
import { Address, formatDate, TxLink } from "./Chain";

export type SealTone = "valid" | "revoked" | "missing";

const RING: Record<SealTone, string> = {
  valid: "ISSUED AND UNREVOKED · RECORDED ON-CHAIN · ",
  revoked: "WITHDRAWN BY ITS ISSUER · RECORDED ON-CHAIN · ",
  missing: "NO MATCHING FINGERPRINT · NOT ON THE LEDGER · ",
};
const WORD: Record<SealTone, string> = { valid: "Authentic", revoked: "Revoked", missing: "No record" };

/** A wax/ink seal: ring text on a circular path, one word in the middle. Purely visual; the verdict is also stated in text. */
export function Seal({ tone, size = 168 }: { tone: SealTone; size?: number }) {
  const pathId = useId();
  return (
    <svg className={`seal seal-${tone}`} width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <path id={pathId} d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" />
      </defs>
      <circle cx="100" cy="100" r="94" className="seal-ring" />
      <circle cx="100" cy="100" r="60" className="seal-ring seal-ring-inner" />
      <text className="seal-ringtext">
        <textPath href={`#${pathId}`} textLength="462">
          {RING[tone]}
        </textPath>
      </text>
      <text x="100" y="108" textAnchor="middle" className="seal-word">
        {WORD[tone]}
      </text>
    </svg>
  );
}

function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CertificateVerdict({ cert, you }: { cert: Certificate; you?: string }) {
  const tone: SealTone = cert.revoked ? "revoked" : "valid";
  const rows: [string, ReactNode][] = [
    ["Recipient", cert.recipientName],
    ["Course", cert.courseTitle],
    ["Issued by", <Address value={cert.issuer} you={you} />],
    ["Issued", formatDate(cert.issuedAt)],
    ["Issue transaction", <TxLink hash={cert.txHash} />],
  ];
  if (cert.revoked) {
    rows.push(["Revoked by", cert.revokedBy ? <Address value={cert.revokedBy} you={you} /> : "unknown"]);
    rows.push(["Revoked", cert.revokedAt ? formatDate(cert.revokedAt) : "unknown"]);
    if (cert.revokeTxHash) rows.push(["Revoke transaction", <TxLink hash={cert.revokeTxHash} />]);
  }
  return (
    <article className={`verdict verdict-${tone}`} aria-live="polite">
      <Seal tone={tone} />
      <div className="verdict-body">
        <h2>{cert.revoked ? "This certificate was revoked." : "This certificate is authentic."}</h2>
        <p className="verdict-lede">
          {cert.revoked
            ? "The file matches a certificate that was issued, but the issuer has since withdrawn it. Do not accept it as valid."
            : `The file matches, byte for byte, the certificate issued to ${cert.recipientName}, and it has not been revoked.`}
        </p>
        {!cert.confirmed && <p className="note">Recently recorded: final after a few more blocks.</p>}
        <Details rows={rows} />
      </div>
    </article>
  );
}

export function MissingVerdict({ zero }: { zero?: boolean }) {
  return (
    <article className="verdict verdict-missing" aria-live="polite">
      <Seal tone="missing" />
      <div className="verdict-body">
        <h2>No certificate matches this file.</h2>
        <p className="verdict-lede">
          {zero
            ? "The all-zero hash is never a real certificate."
            : "Nothing with this fingerprint was ever issued. Either the file was changed after it was issued (even one character changes the fingerprint completely), or it was never issued here."}
        </p>
        <p className="note">Make sure you're checking the original file the issuer sent, not a re-saved or printed copy.</p>
      </div>
    </article>
  );
}

/** The backend hasn't indexed it yet, but the contract itself already knows this hash. */
export function OnChainVerdict({ record, you }: { record: OnChainRecord; you?: string }) {
  const tone: SealTone = record.revoked ? "revoked" : "valid";
  const rows: [string, ReactNode][] = [
    ["Recipient", record.recipientName],
    ["Course", record.courseTitle],
    ["Issued by", <Address value={record.issuer} you={you} />],
    ["Issued", formatDate(record.issuedAt)],
  ];
  if (record.revoked) rows.push(["Revoked", formatDate(record.revokedAt)]);
  return (
    <article className={`verdict verdict-${tone}`} aria-live="polite">
      <Seal tone={tone} />
      <div className="verdict-body">
        <h2>{record.revoked ? "This certificate was revoked." : "This certificate is authentic."}</h2>
        <p className="verdict-lede">Read directly from the contract. The app's index hasn't caught up with this certificate yet.</p>
        <Details rows={rows} />
      </div>
    </article>
  );
}

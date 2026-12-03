import type { Certificate } from "../lib/types";

export function StatusTag({ cert }: { cert: Certificate }) {
  return (
    <span className={`tag tag-${cert.status}`}>
      {cert.revoked ? "Revoked" : "Valid"}
      {!cert.confirmed && <span className="tag-pending"> (confirming)</span>}
    </span>
  );
}

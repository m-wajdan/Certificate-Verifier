import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { Address, formatDate } from "../components/Chain";
import { StatusTag } from "../components/StatusTag";
import { useCertificates } from "../hooks/queries";
import type { CertificateStatus } from "../lib/types";
import { useWallet } from "../wallet/WalletProvider";

const FILTERS: { value?: CertificateStatus; label: string }[] = [
  { label: "All" },
  { value: "valid", label: "Valid" },
  { value: "revoked", label: "Revoked" },
];

export function RegistryPage() {
  const { account } = useWallet();
  const [status, setStatus] = useState<CertificateStatus>();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const { data, isPending, error } = useCertificates({ status, search: deferredSearch || undefined });

  return (
    <section aria-labelledby="registry-title">
      <header className="page-head">
        <h1 id="registry-title">Registry</h1>
        <p className="lede">Every certificate recorded by this contract, newest first. Select a recipient to see the full record.</p>
      </header>

      <div className="toolbar">
        <label className="search">
          <span className="visually-hidden">Search by recipient or course</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by recipient or course" />
        </label>
        <div className="segmented" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" aria-pressed={status === f.value} onClick={() => setStatus(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isPending && <p className="muted">Loading the registry…</p>}
      {error && <p className="error">{error.message}</p>}
      {data?.length === 0 && (
        <p className="empty">
          {deferredSearch || status
            ? "No certificates match. Try a different search or filter."
            : "No certificates have been issued yet. Authorized issuers can add one from Issue & manage."}
        </p>
      )}
      {!!data?.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Recipient</th>
                <th scope="col">Course</th>
                <th scope="col">Issuer</th>
                <th scope="col">Issued</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.certHash}>
                  <td>
                    <Link to={`/?hash=${c.certHash}`}>{c.recipientName}</Link>
                  </td>
                  <td>{c.courseTitle}</td>
                  <td>
                    <Address value={c.issuer} you={account} />
                  </td>
                  <td>{formatDate(c.issuedAt)}</td>
                  <td>
                    <StatusTag cert={c} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

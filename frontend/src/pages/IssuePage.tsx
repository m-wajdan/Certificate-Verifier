import { isAddress } from "ethers";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Address, formatDate, HashBlock, short } from "../components/Chain";
import { ConnectButton } from "../components/ConnectButton";
import { FileDrop, type HashedFile } from "../components/FileDrop";
import { StatusTag } from "../components/StatusTag";
import { TxStatus } from "../components/TxStatus";
import { NETWORK_NAME } from "../config";
import { useCertificates, useIssuer, useIssuers, useLookup } from "../hooks/queries";
import { useTransaction } from "../hooks/useTransaction";
import { appContract } from "../lib/contract";
import type { Certificate } from "../lib/types";
import { normalizeHash } from "../utils/hashFile";
import { useWallet } from "../wallet/WalletProvider";

export function IssuePage() {
  const { account, chainOk } = useWallet();
  const { data: me, isPending, error } = useIssuer(account);

  if (!account || !chainOk)
    return (
      <section className="gate">
        <h1>Issue and manage certificates</h1>
        <p className="lede">
          Issuing and revoking are blockchain transactions, so you sign them with your own wallet on {NETWORK_NAME}. Anyone can verify without a wallet.
        </p>
        <ConnectButton />
      </section>
    );
  if (isPending) return <p className="muted">Checking what this wallet is allowed to do…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const canIssue = me.authorized;
  return (
    <div className="manage">
      <header className="page-head">
        <h1>Issue and manage certificates</h1>
        <p className="lede">
          {me.isOwner
            ? "You're the contract owner: you can issue, revoke any certificate, and decide who else may issue."
            : canIssue
              ? "This wallet is an authorized issuer. You can issue certificates and revoke the ones you issued."
              : "This wallet can't issue certificates yet."}
        </p>
      </header>

      {canIssue ? (
        <IssueForm />
      ) : (
        <section className="panel">
          <h2>Ask for issuer rights</h2>
          <p>
            Only wallets authorized by the contract owner can issue.{" "}
            {me.owner ? (
              <>
                Send your address, <code>{short(account)}</code>, to the owner at <Address value={me.owner} />.
              </>
            ) : (
              "Send your address to the contract owner."
            )}
          </p>
        </section>
      )}

      {(canIssue || me.isOwner) && <IssuedTable account={account} isOwner={me.isOwner} />}
      {me.isOwner && <IssuerPanel account={account} />}
    </div>
  );
}

/* ---------- write action #1: issueCertificate ---------- */

function IssueForm() {
  const { getSigner } = useWallet();
  const tx = useTransaction();
  const [file, setFile] = useState<HashedFile>();
  const [manualHash, setManualHash] = useState("");
  const [recipient, setRecipient] = useState("");
  const [course, setCourse] = useState("");
  const [formError, setFormError] = useState<string>();

  const hash = file?.hash ?? normalizeHash(manualHash) ?? undefined;
  const existing = useLookup(hash);
  const duplicate = existing.data?.found === true;
  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!hash) return setFormError("Choose the certificate file (or paste its fingerprint) first.");
    if (!recipient.trim() || !course.trim()) return setFormError("Enter both the recipient's name and the course title.");
    setFormError(undefined);
    const ok = await tx.run(async () => appContract(await getSigner()).getFunction("issueCertificate")(hash, recipient.trim(), course.trim()));
    if (ok) {
      setFile(undefined);
      setManualHash("");
      setRecipient("");
      setCourse("");
    }
  }

  return (
    <section className="panel" aria-labelledby="issue-title">
      <h2 id="issue-title">Issue a certificate</h2>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <FileDrop
          current={file}
          onHashed={(f) => {
            setFile(f);
            setManualHash("");
            tx.reset();
          }}
          prompt="Drop the final certificate file. Send the recipient this exact file: any later edit breaks verification."
        />
        {!file && (
          <label>
            Or paste its fingerprint
            <input value={manualHash} onChange={(e) => setManualHash(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
          </label>
        )}
        {hash && <HashBlock value={hash} />}
        {existing.data?.found && (
          <p className="warn" role="alert">
            This file was already issued to {existing.data.certificate.recipientName}. The contract will refuse a second issue.{" "}
            <Link to={`/?hash=${hash}`}>See that certificate</Link>
          </p>
        )}
        <div className="two">
          <label>
            Recipient's name
            <input value={recipient} onChange={(e) => setRecipient(e.target.value)} maxLength={120} autoComplete="off" required />
          </label>
          <label>
            Course or award
            <input value={course} onChange={(e) => setCourse(e.target.value)} maxLength={160} autoComplete="off" required />
          </label>
        </div>
        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}
        <div>
          <button type="submit" disabled={busy || duplicate}>
            {busy ? "Issuing…" : "Issue on blockchain"}
          </button>
        </div>
      </form>
      <TxStatus state={tx.state} />
    </section>
  );
}

/* ---------- write action #2: revokeCertificate ---------- */

function IssuedTable({ account, isOwner }: { account: string; isOwner: boolean }) {
  // The owner may revoke anything, so they see the whole registry; an issuer sees their own certificates.
  const { data, isPending, error } = useCertificates(isOwner ? {} : { issuer: account });
  return (
    <section className="panel" aria-labelledby="issued-title">
      <h2 id="issued-title">{isOwner ? "All certificates" : "Certificates you issued"}</h2>
      {isPending && <p className="muted">Loading…</p>}
      {error && <p className="error">{error.message}</p>}
      {data?.length === 0 && <p className="muted">Nothing issued yet. Issued certificates appear here a few seconds after they're confirmed.</p>}
      {!!data?.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Recipient</th>
                <th scope="col">Course</th>
                <th scope="col">Issued</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.certHash}>
                  <td>
                    <Link to={`/?hash=${c.certHash}`}>{c.recipientName}</Link>
                  </td>
                  <td>{c.courseTitle}</td>
                  <td>{formatDate(c.issuedAt)}</td>
                  <td>
                    <StatusTag cert={c} />
                  </td>
                  <td>{!c.revoked && (isOwner || c.issuer === account) && <RevokeButton cert={c} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RevokeButton({ cert }: { cert: Certificate }) {
  const { getSigner } = useWallet();
  const tx = useTransaction();
  const [confirming, setConfirming] = useState(false);
  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";

  const revoke = () => {
    setConfirming(false);
    void tx.run(async () => appContract(await getSigner()).getFunction("revokeCertificate")(cert.certHash));
  };

  return (
    <div className="revoke">
      {tx.state.kind === "idle" || tx.state.kind === "failed" ? (
        confirming ? (
          <span className="revoke-confirm">
            Revoking can't be undone.{" "}
            <button type="button" className="button-danger" onClick={revoke}>
              Revoke
            </button>{" "}
            <button type="button" className="link-button" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="button-quiet" onClick={() => setConfirming(true)} disabled={busy}>
            Revoke…
          </button>
        )
      ) : null}
      <TxStatus state={tx.state} compact />
    </div>
  );
}

/* ---------- write action #3: setIssuerAuthorization (owner only) ---------- */

function IssuerPanel({ account }: { account: string }) {
  const { getSigner } = useWallet();
  const tx = useTransaction();
  const { data: issuers } = useIssuers();
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState<string>();
  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";

  const send = async (target: string, authorized: boolean) => {
    if (!isAddress(target)) return setFormError("That isn't a valid Ethereum address.");
    setFormError(undefined);
    const ok = await tx.run(async () => appContract(await getSigner()).getFunction("setIssuerAuthorization")(target, authorized));
    if (ok) setAddress("");
  };

  return (
    <section className="panel" aria-labelledby="issuers-title">
      <h2 id="issuers-title">Who can issue</h2>
      <ul className="issuers">
        {issuers?.map((i) => (
          <li key={i.address}>
            <Address value={i.address} you={account} />
            {i.isOwner ? (
              <span className="muted">owner</span>
            ) : (
              <button type="button" className="link-button" disabled={busy} onClick={() => void send(i.address, false)}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="inline-field"
        onSubmit={(e) => {
          e.preventDefault();
          void send(address.trim(), true);
        }}
      >
        <label htmlFor="new-issuer" className="visually-hidden">
          Wallet address to authorize
        </label>
        <input id="new-issuer" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x… wallet address" spellCheck={false} />
        <button type="submit" disabled={busy}>
          Authorize issuer
        </button>
      </form>
      {formError && (
        <p className="error" role="alert">
          {formError}
        </p>
      )}
      <TxStatus state={tx.state} />
    </section>
  );
}

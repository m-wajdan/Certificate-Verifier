// Small pieces for showing on-chain identifiers: addresses, hashes, transaction links.
import { useState, type ReactNode } from "react";
import { EXPLORER } from "../config";

export const short = (a: string, head = 6, tail = 4) => (a.length > head + tail + 1 ? `${a.slice(0, head)}…${a.slice(-tail)}` : a);

export function Address({ value, you }: { value: string; you?: string }) {
  const mine = !!you && value.toLowerCase() === you.toLowerCase();
  const text = short(value);
  return (
    <span className="addr" title={value}>
      {EXPLORER ? (
        <a href={`${EXPLORER}/address/${value}`} target="_blank" rel="noreferrer">
          {text}
        </a>
      ) : (
        text
      )}
      {mine && <span className="you"> (you)</span>}
    </span>
  );
}

export function TxLink({ hash, children }: { hash: string; children?: ReactNode }) {
  const label = children ?? short(hash, 10, 6);
  const className = children ? undefined : "hash"; // monospace only when the hash itself is shown
  if (!EXPLORER) return <span className={className} title={hash}>{label}</span>;
  return (
    <a className={className} href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" title={hash}>
      {label}
    </a>
  );
}

/** A full 32-byte hash, broken into groups of 8 so a person can compare two of them by eye. */
export function HashBlock({ value, label = "Certificate fingerprint (SHA-256)" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const groups = value.slice(2).match(/.{1,8}/g) ?? [];
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <figure className="hashblock">
      <figcaption>
        {label}
        <button type="button" className="link-button" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </figcaption>
      <code aria-label={value}>
        <span className="hash-prefix">0x</span>
        {groups.map((g, i) => (
          <span key={i}>{g}</span>
        ))}
      </code>
    </figure>
  );
}

export const formatDate = (iso: string | number) =>
  new Date(typeof iso === "number" ? iso * 1000 : iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

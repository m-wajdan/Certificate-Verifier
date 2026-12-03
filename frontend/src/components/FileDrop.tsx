import { useId, useRef, useState, type DragEvent } from "react";
import { computeFileSha256, type Bytes32 } from "../utils/hashFile";

export interface HashedFile {
  file: File;
  hash: Bytes32;
}

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * A sheet-of-paper drop target. The file never leaves the browser: it is hashed locally with Web Crypto,
 * and only the 32-byte fingerprint is used from then on.
 */
export function FileDrop({ onHashed, current, prompt }: { onHashed: (f: HashedFile) => void; current?: HashedFile; prompt: string }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function take(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      onHashed({ file, hash: await computeFileSha256(file) });
    } catch {
      setError("This file couldn't be read. Try choosing it again.");
    } finally {
      setBusy(false);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
  };

  return (
    <div
      className={`sheet${over ? " sheet-over" : ""}${current ? " sheet-filled" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <input
        ref={input}
        id={inputId}
        type="file"
        className="visually-hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = ""; // choosing the same file again re-hashes it
        }}
      />
      {current ? (
        <div className="sheet-file">
          <span className="sheet-filename">{current.file.name}</span>
          <span className="muted">{kb(current.file.size)}, fingerprinted in your browser</span>
        </div>
      ) : (
        <p className="sheet-prompt">{busy ? "Reading the file…" : prompt}</p>
      )}
      <label htmlFor={inputId} className="button button-quiet">
        {current ? "Choose a different file" : "Choose a file"}
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

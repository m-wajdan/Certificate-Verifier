import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { HashBlock } from "../components/Chain";
import { FileDrop, type HashedFile } from "../components/FileDrop";
import { CertificateVerdict, MissingVerdict, OnChainVerdict } from "../components/Verdict";
import { useLookup, useOnChainCheck } from "../hooks/queries";
import { api } from "../lib/api";
import { isZeroHash, normalizeHash } from "../utils/hashFile";
import { useWallet } from "../wallet/WalletProvider";

export function VerifyPage() {
  const { account } = useWallet();
  const [params, setParams] = useSearchParams();
  const hash = normalizeHash(params.get("hash") ?? "") ?? undefined;
  const [file, setFile] = useState<HashedFile>();
  const [pasted, setPasted] = useState("");
  const [pasteError, setPasteError] = useState<string>();

  const lookup = useLookup(hash);
  const notIndexed = lookup.data?.found === false;
  const onChain = useOnChainCheck(hash, notIndexed);
  const serverHash = useMutation({ mutationFn: (f: File) => api.hashFile(f) });

  const check = (h: string) => setParams({ hash: h }, { replace: false });

  function onHashed(f: HashedFile) {
    setFile(f);
    setPasted("");
    serverHash.reset();
    check(f.hash);
  }

  function onPaste(e: FormEvent) {
    e.preventDefault();
    const h = normalizeHash(pasted);
    if (!h) {
      setPasteError("A fingerprint is 64 hexadecimal characters, optionally starting with 0x.");
      return;
    }
    setPasteError(undefined);
    setFile(undefined);
    check(h);
  }

  function startOver() {
    setFile(undefined);
    setPasted("");
    serverHash.reset();
    setParams({});
  }

  const fileMatchesUrl = !!file && file.hash === hash;

  return (
    <div className="desk">
      <section className="desk-input" aria-labelledby="verify-title">
        <h1 id="verify-title">Check a certificate</h1>
        <p className="lede">
          Drop in the certificate file you were given. Its fingerprint is compared with the one its issuer recorded on the blockchain. If a single byte
          was changed, it won't match.
        </p>

        <FileDrop onHashed={onHashed} current={fileMatchesUrl ? file : undefined} prompt="Drop the certificate file here: PDF, image, or any document." />

        <form className="paste" onSubmit={onPaste}>
          <label htmlFor="paste-hash">Or paste a fingerprint</label>
          <div className="inline-field">
            <input
              id="paste-hash"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="0x9f86d081884c7d659a2feaa0c55ad015…"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!!pasteError}
              aria-describedby={pasteError ? "paste-error" : undefined}
            />
            <button type="submit">Check</button>
          </div>
          {pasteError && (
            <p id="paste-error" className="error">
              {pasteError}
            </p>
          )}
        </form>

        {hash && (
          <>
            <HashBlock value={hash} />
            {fileMatchesUrl && (
              <div className="crosscheck">
                {serverHash.isIdle && (
                  <button type="button" className="link-button" onClick={() => serverHash.mutate(file.file)}>
                    Double-check this fingerprint on the server
                  </button>
                )}
                {serverHash.isPending && <span className="muted">Uploading and fingerprinting…</span>}
                {serverHash.data &&
                  (serverHash.data.certHash === file.hash ? (
                    <span className="ok">The server computed the same fingerprint.</span>
                  ) : (
                    <span className="error">The server computed a different fingerprint: {serverHash.data.certHash}</span>
                  ))}
                {serverHash.error && <span className="error">{serverHash.error.message}</span>}
              </div>
            )}
            <button type="button" className="link-button" onClick={startOver}>
              Check another certificate
            </button>
          </>
        )}
      </section>

      <section className="desk-verdict" aria-label="Result">
        {!hash && (
          <div className="verdict verdict-idle">
            <p>
              The result appears here: <span className="ok">authentic</span>, <span className="error">revoked</span>, or{" "}
              <span className="warn">no record</span>.
            </p>
            <p className="muted">Your file stays on this device. Only its fingerprint is looked up.</p>
          </div>
        )}
        {hash && lookup.isPending && <p className="verdict verdict-idle muted">Looking up the fingerprint…</p>}
        {hash && lookup.error && (
          <p className="verdict verdict-idle error" role="alert">
            {lookup.error.message}
          </p>
        )}
        {lookup.data?.found && <CertificateVerdict cert={lookup.data.certificate} you={account} />}
        {notIndexed && onChain.data?.exists && <OnChainVerdict record={onChain.data} you={account} />}
        {notIndexed && !onChain.isFetching && !onChain.data?.exists && <MissingVerdict zero={!!hash && isZeroHash(hash)} />}
        {notIndexed && onChain.isFetching && <p className="verdict verdict-idle muted">Not in the index yet. Asking the contract directly…</p>}
      </section>
    </div>
  );
}

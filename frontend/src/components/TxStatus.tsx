import type { TxState } from "../hooks/useTransaction";
import { TxLink } from "./Chain";

const STEPS = ["Confirm in wallet", "Pending on-chain", "Confirmed"] as const;

/** The life of one transaction: confirm in wallet -> pending -> confirmed | failed, with a readable error. */
export function TxStatus({ state, compact = false }: { state: TxState; compact?: boolean }) {
  if (state.kind === "idle") return null;

  // index of the step in progress; "confirmed" means every step is done
  const reached = state.kind === "wallet" ? 0 : state.kind === "pending" ? 1 : state.kind === "confirmed" ? STEPS.length : -1;
  const message =
    state.kind === "wallet" ? "Check your wallet and confirm the transaction."
    : state.kind === "pending" ? "Sent. Waiting for it to be included in a block…"
    : state.kind === "confirmed" ? "Confirmed on-chain. The list updates as soon as the indexer sees it."
    : state.message;

  return (
    <div className={`tx tx-${state.kind}${compact ? " tx-compact" : ""}`} role={state.kind === "failed" ? "alert" : "status"} aria-live="polite">
      {!compact && state.kind !== "failed" && (
        <ol className="tx-steps">
          {STEPS.map((label, i) => (
            <li key={label} className={i < reached ? "done" : i === reached ? "current" : ""}>
              {label}
            </li>
          ))}
        </ol>
      )}
      <p>
        {message} {"hash" in state && state.hash && <TxLink hash={state.hash}>View transaction</TxLink>}
      </p>
    </div>
  );
}

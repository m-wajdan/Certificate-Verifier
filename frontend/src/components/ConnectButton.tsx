import { NETWORK_NAME } from "../config";
import { useWallet } from "../wallet/WalletProvider";
import { short } from "./Chain";

export function ConnectButton() {
  const { hasWallet, account, chainOk, connecting, connect, switchChain } = useWallet();
  if (!hasWallet)
    return (
      <a className="button button-quiet" href="https://metamask.io" target="_blank" rel="noreferrer">
        Install MetaMask
      </a>
    );
  if (!account)
    return (
      <button type="button" onClick={() => void connect()} disabled={connecting}>
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  if (!chainOk)
    return (
      <button type="button" className="button-warn" onClick={() => void switchChain()}>
        Switch to {NETWORK_NAME}
      </button>
    );
  return (
    <span className="wallet" title={account}>
      <span className="wallet-dot" aria-hidden="true" />
      {short(account)}
    </span>
  );
}

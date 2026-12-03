import { NavLink, Outlet } from "react-router";
import { NETWORK_NAME } from "../config";
import { useStats } from "../hooks/queries";
import { useWallet } from "../wallet/WalletProvider";
import { ConnectButton } from "./ConnectButton";

function Mark() {
  return (
    <svg className="mark" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.6 1.6" />
      <path d="M11 16.5l3.4 3.4L21.5 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Layout() {
  const { error } = useWallet();
  const { data: stats, isError } = useStats();
  return (
    <div className="app">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header className="masthead">
        <NavLink to="/" className="brand">
          <Mark />
          <span>Certificate Verifier</span>
        </NavLink>
        <nav aria-label="Main">
          <NavLink to="/" end>
            Verify
          </NavLink>
          <NavLink to="/registry">Registry</NavLink>
          <NavLink to="/issue">Issue &amp; manage</NavLink>
        </nav>
        <ConnectButton />
      </header>
      {error && (
        <p className="banner" role="alert">
          {error}
        </p>
      )}
      <main id="main">
        <Outlet />
      </main>
      <footer className="ledger">
        {stats ? (
          <p>
            <strong>{stats.totalIssued}</strong> issued, <strong>{stats.activeValid}</strong> valid, <strong>{stats.totalRevoked}</strong> revoked,{" "}
            <strong>{stats.authorizedIssuersCount}</strong> authorized {stats.authorizedIssuersCount === 1 ? "issuer" : "issuers"}.{" "}
            <span className="muted">
              Indexed to block {stats.sync.lastConfirmedBlock}
              {stats.sync.lagBlocks ? `, ${stats.sync.lagBlocks} behind` : ""} on {NETWORK_NAME}.
            </span>
          </p>
        ) : (
          <p className="muted">{isError ? "The backend isn't reachable, so counts and lookups are unavailable." : "Loading the ledger…"}</p>
        )}
      </footer>
    </div>
  );
}

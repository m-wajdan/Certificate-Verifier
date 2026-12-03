# 🎓 Certificate Verifier

Paper and PDF certificates are easy to forge and hard to check: an employer who receives a diploma has to email the university and wait.
**Certificate Verifier** lets an authorized issuer (a university, a bootcamp, a course instructor) record the **SHA-256 fingerprint** of each
certificate file on Ethereum. Anyone can then drop the file into the app and get an immediate answer: **Authentic**, **Revoked**, or
**No record**. Change a single byte of the file and the fingerprint no longer matches. Issuers can revoke a certificate, and the contract
owner decides who may issue.

Built for the *Build Your Own Small DApp* assignment (idea **#4**, including the **stretch feature**: upload a file and the backend hashes it).
100% TypeScript: Hardhat · Express + PostgreSQL (Prisma) · React (Vite) + MetaMask.

## Team
| Name | Roll no | Main part (contract / backend / frontend) |
|---|---|---|
| | | |

## Architecture

```mermaid
flowchart LR
    U([Verifier / Issuer]) --> FE["React app<br/>(Vite, TanStack Query)"]
    FE -- "SHA-256 of the file<br/>(Web Crypto, in the browser)" --> FE
    FE -- "HTTP: all reads" --> BE["Express API<br/>+ indexer"]
    BE <--> DB[("PostgreSQL<br/>(Prisma)")]
    FE -- "MetaMask signs:<br/>issue / revoke / authorize" --> SC["CertificateVerifier.sol<br/>(Sepolia)"]
    SC -- "events" --> AL["Alchemy webhook"]
    AL -- "POST /webhooks/alchemy" --> BE
    BE -- "eth_getLogs (reconciler)" --> SC
```

- **Reads:** React → Express → PostgreSQL. **Writes:** React → MetaMask → contract → event → webhook/reconciler → PostgreSQL.
- **The file never leaves the browser** for verification: only its 32-byte fingerprint is looked up. (The optional server cross-check
  uploads it on request.)
- **Why does the user sign, not the server?** The issuer's own wallet signature is what proves *who* issued a certificate. If the
  backend held a key and signed for everyone, the chain would only prove "the server said so", and anyone who compromised the server could
  issue certificates.

## Smart contract — `contracts/contracts/CertificateVerifier.sol`
- **Sepolia address:** `0x…` *(fill in after `npm run deploy:sepolia`)* · Etherscan: `https://sepolia.etherscan.io/address/0x…`

| Function | Who can call | Emits | Reverts with |
|---|---|---|---|
| `constructor()` | deployer → becomes `owner` and first issuer | `IssuerAuthorizationUpdated(owner, true)` | |
| `setIssuerAuthorization(address, bool)` | owner only | `IssuerAuthorizationUpdated` | `NotOwner` |
| `issueCertificate(bytes32 certHash, string recipientName, string courseTitle)` | authorized issuers | `CertificateIssued` | `NotAuthorizedIssuer`, `InvalidHash`, `EmptyMetadata`, `CertificateAlreadyExists` |
| `revokeCertificate(bytes32 certHash)` | the certificate's issuer, or the owner | `CertificateRevoked` | `CertificateNotFound`, `CertificateAlreadyRevoked`, `UnauthorizedRevoker` |
| `verifyCertificate(bytes32)` *(view)* | anyone | | returns `exists, isValid, issuer, recipientName, courseTitle, issuedAt, revoked, revokedAt` |
| `isAuthorizedIssuer(address)` *(view)* | anyone | | |

Every event carries **all** the data the backend needs (names, course, timestamps), so the indexer never calls back into the contract.
No ETH is handled, so there is no re-entrancy surface.

## API
| Method & path | Returns |
|---|---|
| `GET /api/certificates?status=valid\|revoked&issuer=0x…&search=text&limit=100` | Array of certificates, newest first |
| `GET /api/certificates/:hash` | `{ found: true, valid, certificate }`, or **404** `{ found: false, valid: false }` |
| `GET /api/stats` | `{ totalIssued, activeValid, totalRevoked, authorizedIssuersCount, sync: {…} }` |
| `GET /api/issuers` | Currently authorized issuers |
| `GET /api/issuers/:address` | `{ address, authorized, isOwner, owner }` (role gating in the UI) |
| `POST /api/hash-file` *(stretch)* | multipart field `file` → `{ certHash, fileName, sizeBytes }` (max 10 MB) |
| `GET /health` · `GET /ready` | Liveness · database + RPC reachable |
| `POST /webhooks/alchemy` | Alchemy webhook receiver (HMAC-verified) |

Errors: `400` invalid input (e.g. a hash that isn't 0x + 64 hex) · `404` not found · `413` file too large · `401/403` bad webhook · `429` rate limit.

## How events become rows (viva cheat-sheet)
1. **Decode:** `backend/src/indexer/decode.ts` turns a raw log into a typed `AppEvent` (addresses and hashes lower-cased).
2. **Store the raw event once:** `ingest()` upserts a `ChainEvent` keyed by `txHash:logIndex`.
3. **Project:** `project()` in `backend/src/indexer/ingest.ts` updates the read-model tables:
   - `IssuerAuthorizationUpdated` → upsert `Issuer` (an older event arriving late can't overwrite a newer one),
   - `CertificateIssued` → upsert `Certificate` by `certHash`,
   - `CertificateRevoked` → upsert `Revocation` (deferred if the certificate isn't indexed yet; the reconciler re-applies it in order).

**"What happens if the same webhook arrives twice?"** Nothing changes. The delivery id is stored in `WebhookDelivery`, so an exact retry is
acknowledged and skipped. If the same *event* arrives again in a different delivery, or from the reconciler, every write is an
**upsert** keyed by `txHash:logIndex` / `certHash`, so it rewrites identical values. There is always exactly one row per certificate.
This is tested in `backend/test/indexing.test.ts` ("is idempotent…").

**Reorgs:** each `Certificate` / `Revocation` / `Issuer` row references its `ChainEvent` with `ON DELETE CASCADE`. When the reconciler
finds that an unconfirmed event isn't on the canonical chain, it deletes the event and the derived rows disappear with it. For example, a
reorged-out revocation makes the certificate valid again (tested). That is why revocation is its own `Revocation` table rather than a
`revoked` boolean column: the API still returns `revoked`, `revokedBy` and `revokedAt`.

## Run it locally
Prerequisites: Node.js 22+, Docker Desktop (or a free Neon Postgres URL), MetaMask.

```bash
# 1. install (all three workspaces)
npm install

# 2. terminal 1: local blockchain (leave running)
npm run chain

# 3. terminal 2: deploy + export ABI/address to backend & frontend + one demo certificate
npm run deploy:local
npm run export:local
npm run sample:local          # writes contracts/sample-certificate.txt: verify THIS file in the app

# 4. database
npm run db:up                 # Postgres in Docker on :5432
#    port 5432 already taken by another Postgres? use another host port:
#    bash:        DB_PORT=5433 npm run db:up
#    PowerShell:  $env:DB_PORT="5433"; npm run db:up       (then use :5433 in DATABASE_URL)

# 5. backend config, then migrate + start
cp backend/.env.example backend/.env
#    set in backend/.env:  RPC_URL="http://127.0.0.1:8545"  CONFIRMATIONS=0  LOG_CHUNK_BLOCKS=1000  RECONCILE_INTERVAL_SECONDS=3
npm run db:migrate
npm run backend               # http://localhost:4000/ready -> {"ok":true,...}

# 6. terminal 3: the app
npm run frontend              # http://localhost:5173
```
In MetaMask, import account **#0** from the `npm run chain` output (public test key, **local use only**) to act as the owner/issuer, and
account #1 or #2 to try a non-issuer. Restarted the chain? Run `deploy:local`, `export:local` and `npm run db:reset` again, and in MetaMask
choose *Settings → Advanced → Clear activity tab data*.

### Tests
```bash
npm run test -w contracts     # 16 Hardhat tests: the 12 from the test plan (9 revert cases) + 4 edge cases
npm run test -w backend       # 18 tests against PostgreSQL: webhook, idempotency, revocation sync, reorg, filters, stats, hash-file
npm run test -w frontend      # 7 tests: error decoding, SHA-256 hashing, hash parsing
npm run typecheck             # all workspaces
npm run build                 # backend + frontend production builds
```
Backend tests create their own database. With a non-default port or Neon, point them at it:
`TEST_DATABASE_URL="postgresql://certverifier:certverifier@localhost:5433/certverifier_test" npm run test -w backend`.

## Deploy to Sepolia
```bash
cd contracts
npx hardhat keystore set SEPOLIA_RPC_URL        # https://eth-sepolia.g.alchemy.com/v2/<KEY>
npx hardhat keystore set SEPOLIA_PRIVATE_KEY    # PRACTICE wallet with SepoliaETH: becomes owner + first issuer
cd ..
npm run deploy:sepolia
npm run export                                  # ABI + address + deploy block -> backend & frontend
npm run webhook:query                           # GraphQL query for the Alchemy Custom Webhook
```
Then in `backend/.env` set your Alchemy `RPC_URL`, `CONFIRMATIONS=6` and `LOG_CHUNK_BLOCKS=10`. Run `ngrok http 4000` and create an
Alchemy **Custom Webhook** (Sepolia) at `https://<ngrok>/webhooks/alchemy` with the printed query. Put its signing key in
`ALCHEMY_WEBHOOK_SIGNING_KEY` and restart the backend.
Changed the contract after deploying? Run `npm run deploy:sepolia:reset`, then `export`, then `db:reset`, then create a new webhook.

## Screenshots
*(add 3–4: Verify → Authentic, Verify → Revoked / No record after editing the file, Issue with the transaction steps, Registry)*

## Demo video
<link>

*Suggested 4-minute script:* tests passing → contract on Etherscan → issue `sample_certificate.pdf` (wallet → pending → confirmed) →
verify it (**Authentic**) → edit one character, verify again (**No record**) → revoke → verify the original again (**Revoked**).

## What I learned / what was hard
*(your own words)*

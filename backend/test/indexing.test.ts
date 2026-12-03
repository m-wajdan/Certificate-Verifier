// End-to-end backend tests: Alchemy webhook -> PostgreSQL -> REST API, plus reconciler confirmation and reorg handling.
import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { Reconciler } from "../src/indexer/reconciler.ts";
import { blockHash, db, encodeLog, FakeChain, now, resetDb, txHash, webhookDelivery } from "./helpers.ts";

const OWNER = "0x00000000000000000000000000000000000000a0"; // = FakeChain.owner
const ISSUER = "0x00000000000000000000000000000000000000a1";
const OTHER = "0x00000000000000000000000000000000000000b2";
const sha = (text: string) => "0x" + createHash("sha256").update(text).digest("hex");
const HASH1 = sha("sample_certificate.pdf");
const HASH2 = sha("another_certificate.pdf");
const ZERO_HASH = "0x" + "0".repeat(64);

function setup() {
  const chain = new FakeChain();
  const reconciler = new Reconciler(db, chain, { deployBlock: 100, confirmations: 2, logChunkBlocks: 10, maxBlocksPerTick: 1000, intervalMs: 1000 });
  const app = createApp({ db, chain, getLastConfirmedBlock: () => reconciler.lastConfirmedBlock() });
  return { chain, reconciler, app };
}

const authorized = (who: string, ok: boolean, block: number, logIndex = 0) => encodeLog("IssuerAuthorizationUpdated", [who, ok], block, logIndex);
const issued = (hash: string, block: number, recipient = "Ali Khan", course = "Blockchain 101", issuer = ISSUER, logIndex = 0) =>
  encodeLog("CertificateIssued", [hash, issuer, recipient, course, now() - 60], block, logIndex);
const revoked = (hash: string, block: number, by = ISSUER, logIndex = 0, hashOfBlock = blockHash(block)) =>
  encodeLog("CertificateRevoked", [hash, by, now()], block, logIndex, hashOfBlock);

async function deliver(app: ReturnType<typeof setup>["app"], id: string, block: number, logs: ReturnType<typeof encodeLog>[], hash?: string) {
  const { body, signature } = webhookDelivery(id, block, logs, hash);
  return request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", signature).send(body);
}

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("Alchemy webhook ingestion", () => {
  it("indexes an issued certificate and serves it via the API", async () => {
    const { app } = setup();
    expect((await deliver(app, "whevt_1", 101, [authorized(ISSUER, true, 101), issued(HASH1, 101, "Ali Khan", "Blockchain 101", ISSUER, 1)])).status).toBe(200);

    const row = await db.certificate.findUnique({ where: { certHash: HASH1 } });
    expect(row).toMatchObject({ certHash: HASH1, issuerAddress: ISSUER, recipientName: "Ali Khan", courseTitle: "Blockchain 101" });

    const list = await request(app).get("/api/certificates");
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body)).toBe(true);
    expect(list.body).toHaveLength(1);

    const detail = await request(app).get(`/api/certificates/${HASH1}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      found: true,
      valid: true,
      certificate: { certHash: HASH1, issuer: ISSUER, recipientName: "Ali Khan", status: "valid", revoked: false, confirmed: false },
    });
  });

  it("rejects forged deliveries", async () => {
    const { app } = setup();
    const { body } = webhookDelivery("whevt_x", 101, [issued(HASH1, 101)]);
    const res = await request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", "00".repeat(32)).send(body);
    expect(res.status).toBe(401);
    expect(await db.certificate.count()).toBe(0);
  });

  it("is idempotent: a replayed delivery leaves exactly one row per certHash", async () => {
    const { app, chain, reconciler } = setup();
    const logs = [issued(HASH1, 101)];
    await deliver(app, "whevt_1", 101, logs);
    const again = await deliver(app, "whevt_1", 101, logs);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ ok: true, duplicate: true });

    // The same event under a NEW delivery id (Alchemy re-sends) and then via the reconciler, twice.
    await deliver(app, "whevt_2", 101, logs);
    chain.logs = logs;
    chain.head = 110;
    await reconciler.tick();
    await reconciler.tick();

    expect(await db.certificate.count({ where: { certHash: HASH1 } })).toBe(1);
    expect(await db.chainEvent.count()).toBe(1);
  });

  it("syncs a revocation: revoked flag, revokedBy and revokedAt", async () => {
    const { app } = setup();
    await deliver(app, "whevt_1", 101, [issued(HASH1, 101)]);
    await deliver(app, "whevt_2", 102, [revoked(HASH1, 102, OWNER)]);

    const detail = await request(app).get(`/api/certificates/${HASH1}`);
    expect(detail.status).toBe(200);
    expect(detail.body.found).toBe(true);
    expect(detail.body.valid).toBe(false);
    expect(detail.body.certificate).toMatchObject({ status: "revoked", revoked: true, revokedBy: OWNER });
    expect(detail.body.certificate.revokedAt).toEqual(expect.any(String));
    expect(detail.body.certificate.revokeTxHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("defers a revocation that arrives before its issuance, and the reconciler repairs it", async () => {
    const { app, chain, reconciler } = setup();
    const issue = issued(HASH1, 101);
    const revoke = revoked(HASH1, 102);
    await deliver(app, "whevt_r", 102, [revoke]); // out of order
    expect(await db.revocation.count()).toBe(0);

    chain.logs = [issue, revoke];
    chain.head = 110;
    await reconciler.tick();
    expect(await db.revocation.count()).toBe(1);
    expect((await request(app).get(`/api/certificates/${HASH1}`)).body.valid).toBe(false);
  });

  it("keeps the newest issuer authorization even when an older event arrives late", async () => {
    const { app } = setup();
    await deliver(app, "whevt_new", 105, [authorized(ISSUER, false, 105)]);
    await deliver(app, "whevt_old", 101, [authorized(ISSUER, true, 101)]); // older, delivered late
    expect((await request(app).get(`/api/issuers/${ISSUER}`)).body).toMatchObject({ address: ISSUER, authorized: false, isOwner: false });
  });
});

describe("Reconciler", () => {
  it("backfills history from the deploy block and confirms events", async () => {
    const { chain, reconciler, app } = setup();
    chain.logs = [authorized(OWNER, true, 100), issued(HASH1, 101), issued(HASH2, 130, "Sara Ahmed", "Solidity")];
    chain.head = 131; // confirmations = 2 -> safe head 129
    const r = await reconciler.tick();
    expect(r).toMatchObject({ from: 100, to: 129 });
    expect(await db.certificate.count()).toBe(1); // block 130 not final yet
    expect(await db.chainEvent.count({ where: { confirmed: false } })).toBe(0);

    chain.head = 140;
    await reconciler.tick();
    const list = await request(app).get("/api/certificates");
    expect(list.body).toHaveLength(2);
    expect(list.body.every((c: { confirmed: boolean }) => c.confirmed)).toBe(true);
  });

  it("removes a webhook revocation that was reorged out, making the certificate valid again", async () => {
    const { app, chain, reconciler } = setup();
    const issue = issued(HASH1, 101);
    const orphanRevoke = revoked(HASH1, 105, ISSUER, 0, blockHash(105, "f")); // on a fork
    await deliver(app, "whevt_i", 101, [issue]);
    await deliver(app, "whevt_o", 105, [orphanRevoke], blockHash(105, "f"));
    expect((await request(app).get(`/api/certificates/${HASH1}`)).body.valid).toBe(false);

    chain.logs = [issue]; // canonical chain: the revocation never happened
    chain.head = 120;
    const r = await reconciler.tick();
    expect(r?.removed).toBe(1);
    expect((await request(app).get(`/api/certificates/${HASH1}`)).body).toMatchObject({ found: true, valid: true });
  });

  it("ignores late webhook retries for blocks already finalized", async () => {
    const { app, chain, reconciler } = setup();
    chain.logs = [issued(HASH1, 101)];
    chain.head = 150;
    await reconciler.tick(); // finalized up to 148
    await deliver(app, "whevt_late", 120, [encodeLog("CertificateRevoked", [HASH1, ISSUER, now()], 120, 0, blockHash(120), txHash())]);
    expect(await db.revocation.count()).toBe(0); // reconciler data is authoritative for finalized blocks
  });
});

describe("REST API", () => {
  async function seeded() {
    const ctx = setup();
    await deliver(ctx.app, "whevt_1", 101, [
      authorized(OWNER, true, 101),
      authorized(ISSUER, true, 101, 1),
      issued(HASH1, 101, "Ali Khan", "Blockchain 101", ISSUER, 2),
      issued(HASH2, 101, "Sara Ahmed", "Solidity Basics", OWNER, 3),
    ]);
    await deliver(ctx.app, "whevt_2", 102, [revoked(HASH2, 102, OWNER)]);
    return ctx;
  }

  it("filters the list by status, issuer and search text", async () => {
    const { app } = await seeded();
    const valid = await request(app).get("/api/certificates?status=valid");
    expect(valid.body.map((c: { certHash: string }) => c.certHash)).toEqual([HASH1]);
    const rev = await request(app).get("/api/certificates?status=revoked");
    expect(rev.body.map((c: { certHash: string }) => c.certHash)).toEqual([HASH2]);
    const byIssuer = await request(app).get(`/api/certificates?issuer=${OWNER.toUpperCase().replace("0X", "0x")}`);
    expect(byIssuer.body).toHaveLength(1);
    expect(byIssuer.body[0].issuer).toBe(OWNER);
    const search = await request(app).get("/api/certificates?search=solidity");
    expect(search.body.map((c: { recipientName: string }) => c.recipientName)).toEqual(["Sara Ahmed"]);
  });

  it("returns 404 { found: false } for an unknown hash such as 0x000…0", async () => {
    const { app } = setup();
    const res = await request(app).get(`/api/certificates/${ZERO_HASH}`);
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ found: false, valid: false });
  });

  it("returns accurate stats", async () => {
    const { app } = await seeded();
    const res = await request(app).get("/api/stats");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ totalIssued: 2, activeValid: 1, totalRevoked: 1, authorizedIssuersCount: 2 });
    expect(res.body.totalIssued).toBe(await db.certificate.count());
  });

  it("reports issuer authorization from the database and ownership from the chain", async () => {
    const { app } = await seeded();
    expect((await request(app).get(`/api/issuers/${OWNER}`)).body).toMatchObject({ authorized: true, isOwner: true });
    expect((await request(app).get(`/api/issuers/${ISSUER}`)).body).toMatchObject({ authorized: true, isOwner: false });
    expect((await request(app).get(`/api/issuers/${OTHER}`)).body).toMatchObject({ authorized: false, isOwner: false });
    const list = await request(app).get("/api/issuers");
    expect(list.body.map((i: { address: string }) => i.address)).toEqual([OWNER, ISSUER]);
  });

  it("hashes an uploaded file exactly like the browser does (SHA-256 -> bytes32)", async () => {
    const { app } = setup();
    const bytes = Buffer.from("%PDF-1.7 sample certificate");
    const res = await request(app).post("/api/hash-file").attach("file", bytes, "sample_certificate.pdf");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ certHash: "0x" + createHash("sha256").update(bytes).digest("hex"), fileName: "sample_certificate.pdf", sizeBytes: bytes.length });
    expect((await request(app).post("/api/hash-file")).status).toBe(400);
  });

  it("returns 400 for invalid input and 404 for unknown routes", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/certificates/not-a-hash")).status).toBe(400);
    expect((await request(app).get("/api/certificates/0x1234")).status).toBe(400);
    expect((await request(app).get("/api/certificates?status=expired")).status).toBe(400);
    expect((await request(app).get("/api/certificates?issuer=nope")).status).toBe(400);
    expect((await request(app).get("/api/issuers/not-an-address")).status).toBe(400);
    expect((await request(app).get("/api/nope")).status).toBe(404);
  });
});

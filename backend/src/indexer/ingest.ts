// Idempotent event ingestion + projection into read-models.
// Safe to call many times with the same log (webhook retries, reconciler re-scans).
import type { Db } from "../lib/db.ts";
import { logger } from "../lib/logger.ts";
import type { DecodedLog } from "./decode.ts";

export type IngestSource = "WEBHOOK" | "RECONCILER";
export type IngestResult = "applied" | "deferred";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export async function ingest(db: Db, ev: DecodedLog, source: IngestSource): Promise<IngestResult> {
  return db.$transaction(async (tx) => {
    const existing = await tx.chainEvent.findUnique({ where: { id: ev.id } });
    if (existing && existing.blockHash !== ev.blockHash) {
      // Same tx re-included in a different block after a reorg: drop the stale version (cascades to read-models).
      await tx.chainEvent.delete({ where: { id: ev.id } });
    }
    const confirmed = source === "RECONCILER";
    await tx.chainEvent.upsert({
      where: { id: ev.id },
      create: {
        id: ev.id,
        eventName: ev.name,
        blockNumber: ev.blockNumber,
        blockHash: ev.blockHash,
        blockTimestamp: new Date(ev.blockTimestamp * 1000),
        txHash: ev.txHash,
        logIndex: ev.logIndex,
        args: ev.args,
        source,
        confirmed,
      },
      update: confirmed ? { confirmed: true } : {},
    });
    return project(tx, ev);
  });
}

/**
 * How each event changes the read-model tables. Every branch is an UPSERT keyed by something the event determines
 * (issuer address, certHash, event id), so processing the same event twice - a retried webhook, then the
 * reconciler re-scanning the same block - leaves exactly the same rows behind.
 */
async function project(tx: Tx, ev: DecodedLog): Promise<IngestResult> {
  switch (ev.name) {
    case "IssuerAuthorizationUpdated": {
      const current = await tx.issuer.findUnique({ where: { address: ev.args.issuer } });
      // Events can arrive out of order (webhook vs reconciler). Only a NEWER event may overwrite the stored state.
      if (current && isOlder(ev, current)) return "applied";
      const data = { authorized: ev.args.authorized, blockNumber: ev.blockNumber, logIndex: ev.logIndex, eventId: ev.id };
      await tx.issuer.upsert({ where: { address: ev.args.issuer }, create: { address: ev.args.issuer, ...data }, update: data });
      return "applied";
    }
    case "CertificateIssued": {
      const a = ev.args;
      const data = {
        issuerAddress: a.issuer,
        recipientName: a.recipientName,
        courseTitle: a.courseTitle,
        issuedAt: new Date(a.issuedAt * 1000),
        txHash: ev.txHash,
        blockNumber: ev.blockNumber,
        eventId: ev.id,
      };
      // The contract allows one issuance per hash, so the latest evidence for this hash is the canonical one
      // (after a reorg the same issuance can come back in a different transaction).
      await tx.certificate.upsert({ where: { certHash: a.certHash }, create: { certHash: a.certHash, ...data }, update: data });
      return "applied";
    }
    case "CertificateRevoked": {
      // Revoked before we have seen it issued (out-of-order delivery): keep the raw event, project it later.
      if (!(await tx.certificate.findUnique({ where: { certHash: ev.args.certHash } }))) return defer(ev);
      const clash = await tx.revocation.findUnique({ where: { certHash: ev.args.certHash } });
      if (clash && clash.id !== ev.id) {
        // Impossible on a canonical chain (the contract rejects a second revoke) - only after a reorg. Newest evidence wins.
        await tx.revocation.delete({ where: { id: clash.id } });
      }
      await tx.revocation.upsert({
        where: { id: ev.id },
        create: {
          id: ev.id,
          certHash: ev.args.certHash,
          revokedBy: ev.args.revokedBy,
          revokedAt: new Date(ev.args.revokedAt * 1000),
          txHash: ev.txHash,
          blockNumber: ev.blockNumber,
        },
        update: {},
      });
      return "applied";
    }
  }
}

const isOlder = (ev: DecodedLog, stored: { blockNumber: number; logIndex: number }) =>
  ev.blockNumber < stored.blockNumber || (ev.blockNumber === stored.blockNumber && ev.logIndex < stored.logIndex);

function defer(ev: DecodedLog): IngestResult {
  // The parent record this event refers to is not indexed yet - out-of-order delivery.
  // The raw event is stored; the reconciler re-applies it when it processes the block range in order.
  logger.warn({ event: ev.name, id: ev.id, args: ev.args }, "projection deferred: parent record not indexed yet");
  return "deferred";
}

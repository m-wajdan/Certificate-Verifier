import { Router } from "express";
import type { ChainReader } from "../lib/chain.ts";
import type { Db } from "../lib/db.ts";
import { logger } from "../lib/logger.ts";
import { address } from "./validation.ts";

export function issuersRouter(db: Db, chain: ChainReader) {
  const r = Router();

  // The contract has no ownership transfer, so the owner never changes: read it once and keep it.
  let owner: string | undefined;
  const getOwner = async () => {
    if (owner) return owner;
    try {
      owner = await chain.getOwner();
    } catch (err) {
      logger.warn({ err }, "could not read contract owner");
    }
    return owner ?? null;
  };

  // GET /api/issuers  -> every currently authorized issuer (from indexed IssuerAuthorizationUpdated events)
  r.get("/", async (_req, res) => {
    const [issuers, ownerAddress] = await Promise.all([
      db.issuer.findMany({ where: { authorized: true }, orderBy: { blockNumber: "asc" }, include: { event: { select: { confirmed: true } } } }),
      getOwner(),
    ]);
    res.json(issuers.map((i) => ({ address: i.address, authorized: i.authorized, isOwner: i.address === ownerAddress, confirmed: i.event.confirmed })));
  });

  // GET /api/issuers/:address  -> can this wallet issue? is it the owner? (frontend role gating)
  r.get("/:address", async (req, res) => {
    const addr = address.parse(req.params.address);
    const [issuer, ownerAddress] = await Promise.all([db.issuer.findUnique({ where: { address: addr } }), getOwner()]);
    res.json({ address: addr, authorized: issuer?.authorized ?? false, isOwner: addr === ownerAddress, owner: ownerAddress });
  });

  return r;
}

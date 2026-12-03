import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.ts";
import type { Db } from "../lib/db.ts";
import { address, certHash } from "./validation.ts";

const listQuery = z.object({
  status: z.enum(["valid", "revoked"]).optional(),
  issuer: address.optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

const withRelations = { revocation: true, event: { select: { confirmed: true } } } as const;
type CertificateRow = Prisma.CertificateGetPayload<{ include: typeof withRelations }>;

/** The JSON shape of one certificate (the frontend mirrors it in frontend/src/lib/types.ts). */
function toDto(c: CertificateRow) {
  const revoked = c.revocation !== null;
  return {
    certHash: c.certHash,
    issuer: c.issuerAddress,
    recipientName: c.recipientName,
    courseTitle: c.courseTitle,
    issuedAt: c.issuedAt,
    txHash: c.txHash,
    blockNumber: c.blockNumber,
    confirmed: c.event.confirmed, // false = seen via webhook, not yet CONFIRMATIONS blocks deep
    status: revoked ? ("revoked" as const) : ("valid" as const),
    revoked,
    revokedBy: c.revocation?.revokedBy ?? null,
    revokedAt: c.revocation?.revokedAt ?? null,
    revokeTxHash: c.revocation?.txHash ?? null,
  };
}

export function certificatesRouter(db: Db) {
  const r = Router();

  // GET /api/certificates?status=valid|revoked&issuer=0x..&search=ali&limit=100  -> newest first
  r.get("/", async (req, res) => {
    const q = listQuery.parse(req.query);
    const where: Prisma.CertificateWhereInput = {
      ...(q.status === "valid" && { revocation: { is: null } }),
      ...(q.status === "revoked" && { revocation: { isNot: null } }),
      ...(q.issuer && { issuerAddress: q.issuer }),
      ...(q.search && {
        OR: [{ recipientName: { contains: q.search, mode: "insensitive" } }, { courseTitle: { contains: q.search, mode: "insensitive" } }],
      }),
    };
    const rows = await db.certificate.findMany({ where, orderBy: [{ issuedAt: "desc" }, { blockNumber: "desc" }], take: q.limit, include: withRelations });
    res.json(rows.map(toDto));
  });

  // GET /api/certificates/:hash  -> { found, valid, certificate } or 404 { found: false, valid: false }
  r.get("/:hash", async (req, res) => {
    const hash = certHash.parse(req.params.hash);
    const row = await db.certificate.findUnique({ where: { certHash: hash }, include: withRelations });
    if (!row) {
      res.status(404).json({ found: false, valid: false, certHash: hash });
      return;
    }
    const certificate = toDto(row);
    res.json({ found: true, valid: !certificate.revoked, certificate });
  });

  return r;
}

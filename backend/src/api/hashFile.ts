// Stretch feature: upload a certificate file (PDF, image, anything) and get back the SHA-256 the contract stores.
// The browser computes the same hash itself with Web Crypto; this endpoint lets a reviewer cross-check it server-side.
import { createHash } from "node:crypto";
import { Router } from "express";
import multer from "multer";

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

export function hashFileRouter() {
  const r = Router();

  // POST /api/hash-file  (multipart/form-data, field "file")  -> { certHash, fileName, sizeBytes }
  r.post("/", upload.single("file"), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'send the certificate as multipart/form-data in a field named "file"' });
      return;
    }
    const certHash = "0x" + createHash("sha256").update(req.file.buffer).digest("hex");
    res.json({ certHash, fileName: req.file.originalname, sizeBytes: req.file.size });
  });

  return r;
}

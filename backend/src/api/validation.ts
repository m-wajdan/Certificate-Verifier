// Shared zod validators for route params/queries. Invalid input -> ZodError -> 400 (see middleware/errors.ts).
import { isAddress } from "ethers";
import { z } from "zod";

export const address = z
  .string()
  .refine((a) => isAddress(a), "invalid address")
  .transform((a) => a.toLowerCase());

/** A bytes32 hash as the contract stores it: 0x + 64 hex chars. Normalised to lower case. */
export const certHash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "certificate hash must be 0x followed by 64 hex characters (a SHA-256 / bytes32)")
  .transform((h) => h.toLowerCase());

// Typed client for the Express backend. The frontend reads data from the backend, not from the chain.
import { API_URL } from "../config";
import type { Certificate, CertificateFilters, CertificateLookup, HashFileResult, IssuerInfo, IssuerListItem, Stats } from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, { ...init, headers: { accept: "application/json", ...init.headers } });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "Can't reach the backend. Check that it is running and VITE_API_URL is correct.");
  }
}

async function failure(res: Response): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; details?: { message: string }[] };
  throw new ApiError(res.status, body.details?.[0]?.message ?? body.error ?? `Request failed (${res.status})`);
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await request(path, { signal });
  if (!res.ok) return failure(res);
  return res.json() as Promise<T>;
}

function query(params: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const api = {
  certificates: (f: CertificateFilters = {}, signal?: AbortSignal) =>
    get<Certificate[]>(`/api/certificates${query({ status: f.status, issuer: f.issuer, search: f.search })}`, signal),

  /** 404 is an answer ("not issued"), not an error. */
  lookup: async (hash: string, signal?: AbortSignal): Promise<CertificateLookup> => {
    const res = await request(`/api/certificates/${hash}`, { signal });
    if (res.ok || res.status === 404) return res.json() as Promise<CertificateLookup>;
    return failure(res);
  },

  issuer: (address: string, signal?: AbortSignal) => get<IssuerInfo>(`/api/issuers/${address}`, signal),
  issuers: (signal?: AbortSignal) => get<IssuerListItem[]>("/api/issuers", signal),
  stats: (signal?: AbortSignal) => get<Stats>("/api/stats", signal),

  /** Stretch feature: the server hashes the same file, so the browser's result can be cross-checked. */
  hashFile: async (file: File): Promise<HashFileResult> => {
    const body = new FormData();
    body.append("file", file);
    const res = await request("/api/hash-file", { method: "POST", body });
    if (!res.ok) return failure(res);
    return res.json() as Promise<HashFileResult>;
  },
};

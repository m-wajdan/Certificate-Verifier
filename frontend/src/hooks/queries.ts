// Server state via TanStack Query: caching, background refetch, faster polling while something is unconfirmed.
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { verifyOnChain } from "../lib/contract";
import type { CertificateFilters } from "../lib/types";
import { useWallet } from "../wallet/WalletProvider";

export const keys = {
  certificates: (f: CertificateFilters) => ["certificates", f.status ?? "all", f.issuer ?? "", f.search ?? ""] as const,
  lookup: (hash?: string) => ["lookup", hash] as const,
  onChain: (hash?: string) => ["onchain", hash] as const,
  issuer: (address?: string) => ["issuer", address] as const,
  issuers: ["issuers"] as const,
  stats: ["stats"] as const,
};

export const useCertificates = (f: CertificateFilters, enabled = true) =>
  useQuery({
    queryKey: keys.certificates(f),
    queryFn: ({ signal }) => api.certificates(f, signal),
    enabled,
    refetchInterval: (q) => (q.state.data?.some((c) => !c.confirmed) ? 4_000 : 15_000),
  });

export const useLookup = (hash?: string) =>
  useQuery({
    queryKey: keys.lookup(hash),
    queryFn: ({ signal }) => api.lookup(hash!, signal),
    enabled: !!hash,
    retry: false,
    refetchInterval: (q) => (q.state.data?.found && !q.state.data.certificate.confirmed ? 4_000 : false),
  });

/** Fallback when the backend has no record: ask the contract directly (needs a wallet on the right network). */
export function useOnChainCheck(hash: string | undefined, enabled: boolean) {
  const { chainOk } = useWallet();
  const eth = typeof window !== "undefined" ? window.ethereum : undefined;
  return useQuery({
    queryKey: keys.onChain(hash),
    queryFn: () => verifyOnChain(eth!, hash!),
    enabled: enabled && !!hash && !!eth && chainOk,
    retry: false,
  });
}

export const useIssuer = (address?: string) =>
  useQuery({ queryKey: keys.issuer(address), queryFn: ({ signal }) => api.issuer(address!, signal), enabled: !!address });

export const useIssuers = (enabled = true) => useQuery({ queryKey: keys.issuers, queryFn: ({ signal }) => api.issuers(signal), enabled });

export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: ({ signal }) => api.stats(signal), refetchInterval: 15_000 });

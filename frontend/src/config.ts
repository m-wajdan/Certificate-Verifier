import { CHAIN_ID } from "./generated/contract";

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:4000";

// Widened to number: the generated file pins CHAIN_ID to a literal (31337 or 11155111) and this must compile for both.
const chainId: number = CHAIN_ID;

/** Block explorer for the configured chain. The local Hardhat chain (31337) has none. */
export const EXPLORER: string | null = chainId === 11155111 ? "https://sepolia.etherscan.io" : null;
export const NETWORK_NAME = chainId === 11155111 ? "Sepolia" : chainId === 31337 ? "Hardhat Local" : `chain ${chainId}`;

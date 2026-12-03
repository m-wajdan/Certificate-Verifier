import { BrowserProvider, Contract, Interface, type Eip1193Provider, type Signer } from "ethers";
import { CONTRACT_ABI, CONTRACT_ADDRESS } from "../generated/contract";

export const contractInterface = new Interface(CONTRACT_ABI);
export const isContractConfigured = !/^0x0{40}$/.test(CONTRACT_ADDRESS);

export function appContract(signer: Signer) {
  return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
}

export interface OnChainRecord {
  exists: boolean;
  isValid: boolean;
  issuer: string;
  recipientName: string;
  courseTitle: string;
  issuedAt: number;
  revoked: boolean;
  revokedAt: number;
}

/** Direct read of verifyCertificate() through the user's wallet (a view call: free, no signature). */
export async function verifyOnChain(eth: Eip1193Provider, certHash: string): Promise<OnChainRecord> {
  const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, new BrowserProvider(eth));
  const r = await contract.getFunction("verifyCertificate")(certHash);
  return {
    exists: Boolean(r.exists),
    isValid: Boolean(r.isValid),
    issuer: String(r.issuer).toLowerCase(),
    recipientName: String(r.recipientName),
    courseTitle: String(r.courseTitle),
    issuedAt: Number(r.issuedAt),
    revoked: Boolean(r.revoked),
    revokedAt: Number(r.revokedAt),
  };
}

const FRIENDLY: Record<string, string> = {
  NotOwner: "Only the contract owner can change who may issue certificates.",
  NotAuthorizedIssuer: "This wallet isn't an authorized issuer. Ask the contract owner to authorize it.",
  InvalidHash: "The certificate hash is empty. Choose a file or paste a 64-character hash.",
  EmptyMetadata: "Enter both the recipient's name and the course title.",
  CertificateAlreadyExists: "A certificate with this exact file has already been issued.",
  CertificateNotFound: "No certificate with this hash has been issued.",
  CertificateAlreadyRevoked: "This certificate is already revoked.",
  UnauthorizedRevoker: "Only the issuer of this certificate or the contract owner can revoke it.",
};

/** Turn wallet / RPC / contract errors into a sentence a user understands. */
export function explainError(err: unknown): string {
  const e = err as {
    code?: string | number;
    data?: string;
    info?: { error?: { data?: string | { data?: string }; code?: number } };
    error?: { data?: string };
    shortMessage?: string;
    message?: string;
  };
  if (e.code === "ACTION_REJECTED" || e.code === 4001 || e.info?.error?.code === 4001) return "You rejected the request in your wallet.";
  if (e.code === "INSUFFICIENT_FUNDS") return "Not enough ETH to pay for gas. Get SepoliaETH from a faucet.";
  const nested = e.info?.error?.data;
  const data = e.data ?? (typeof nested === "string" ? nested : nested?.data) ?? e.error?.data;
  if (typeof data === "string" && data.startsWith("0x") && data.length >= 10) {
    try {
      const parsed = contractInterface.parseError(data);
      if (parsed) return FRIENDLY[parsed.name] ?? `The contract rejected the transaction (${parsed.name}).`;
    } catch {
      /* not one of our errors */
    }
  }
  return e.shortMessage ?? e.message ?? "Something went wrong.";
}

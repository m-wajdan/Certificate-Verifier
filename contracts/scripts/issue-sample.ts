// Seeds one demo certificate so the app has data right after deploying.
//   npm run sample:local      (local Hardhat node)
//   npm run sample:sepolia    (Sepolia, signed by your SEPOLIA_PRIVATE_KEY = the owner/issuer)
// Optional: FILE=path/to/certificate.pdf RECIPIENT="Ali Khan" COURSE="Blockchain 101"
// Without FILE, a small text "certificate" is generated and its SHA-256 is anchored; the text is written to
// contracts/sample-certificate.txt so you can drop that exact file into the Verify page.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { network } from "hardhat";
import { CONTRACT_NAME, IGNITION_MODULE } from "./dapp.config.js";

const { ethers, networkName } = await network.create();
const chainId = networkName === "localhost" ? 31337 : 11155111;
const root = path.resolve(import.meta.dirname, "..");
const deployed = JSON.parse(readFileSync(path.join(root, `ignition/deployments/chain-${chainId}/deployed_addresses.json`), "utf8"));
const address: string = deployed[`${IGNITION_MODULE}#${CONTRACT_NAME}`];

const recipient = process.env.RECIPIENT ?? "Ali Khan";
const course = process.env.COURSE ?? "Blockchain 101";
let bytes: Buffer;
if (process.env.FILE) {
  bytes = readFileSync(process.env.FILE);
} else {
  bytes = Buffer.from(`Certificate of completion\n${recipient}\n${course}\nIssued ${new Date().toISOString()}\n`);
  writeFileSync(path.join(root, "sample-certificate.txt"), bytes);
  console.log("wrote contracts/sample-certificate.txt (verify this exact file in the app)");
}
const certHash = "0x" + createHash("sha256").update(bytes).digest("hex");

const contract = await ethers.getContractAt(CONTRACT_NAME, address);
const tx = await contract.issueCertificate(certHash, recipient, course);
console.log(`issuing ${certHash} for "${recipient}" / "${course}" - tx ${tx.hash}`);
await tx.wait();
console.log("✔ certificate issued");

import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys CertificateVerifier. The deployer (account #0) becomes the owner and the first authorized issuer.
export default buildModule("CertificateVerifierModule", (m) => {
  const certificateVerifier = m.contract("CertificateVerifier");
  return { certificateVerifier };
});

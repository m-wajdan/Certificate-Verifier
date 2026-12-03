// TypeScript tests: how the backend/frontend experience the contract (events, custom errors, access control).
// Numbered to match the test plan (plan §7.1); the last block adds edge cases on top of it.
import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const sha256 = (text: string) => ethers.sha256(ethers.toUtf8Bytes(text));
const HASH1 = sha256("certificate-1.pdf contents");
const HASH2 = sha256("certificate-2.pdf contents");
const ZERO = ethers.ZeroHash;

describe("CertificateVerifier", function () {
  async function deployFixture() {
    const [owner, addr1, addr2] = await ethers.getSigners();
    const verifier = await ethers.deployContract("CertificateVerifier");
    return { verifier, owner, addr1, addr2 };
  }

  /** Owner authorizes addr1, and addr1 issues HASH1. */
  async function issuedFixture() {
    const base = await deployFixture();
    await base.verifier.setIssuerAuthorization(base.addr1.address, true);
    await base.verifier.connect(base.addr1).issueCertificate(HASH1, "Ali Khan", "Blockchain 101");
    return base;
  }

  describe("issuer management", function () {
    it("1. initializes owner, deployer issuer rights and zero certificates", async function () {
      const { verifier, owner } = await networkHelpers.loadFixture(deployFixture);
      expect(await verifier.owner()).to.equal(owner.address);
      expect(await verifier.authorizedIssuers(owner.address)).to.equal(true);
      expect(await verifier.isAuthorizedIssuer(owner.address)).to.equal(true);
      expect(await verifier.totalCertificates()).to.equal(0n);
    });

    it("2. lets the owner authorize a new issuer (emits IssuerAuthorizationUpdated)", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(deployFixture);
      await expect(verifier.setIssuerAuthorization(addr1.address, true))
        .to.emit(verifier, "IssuerAuthorizationUpdated")
        .withArgs(addr1.address, true);
      expect(await verifier.isAuthorizedIssuer(addr1.address)).to.equal(true);
    });

    it("3. reverts with NotOwner when a non-owner tries to authorize an issuer", async function () {
      const { verifier, addr1, addr2 } = await networkHelpers.loadFixture(deployFixture);
      await expect(verifier.connect(addr1).setIssuerAuthorization(addr2.address, true)).to.be.revertedWithCustomError(verifier, "NotOwner");
    });
  });

  describe("issuing", function () {
    it("4. lets an authorized issuer issue a certificate (stores data, counts it, emits CertificateIssued)", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(deployFixture);
      await verifier.setIssuerAuthorization(addr1.address, true);
      const tx = verifier.connect(addr1).issueCertificate(HASH1, "Ali Khan", "Blockchain 101");
      await expect(tx)
        .to.emit(verifier, "CertificateIssued")
        .withArgs(HASH1, addr1.address, "Ali Khan", "Blockchain 101", (t: bigint) => t > 0n);
      expect(await verifier.totalCertificates()).to.equal(1n);
      const v = await verifier.verifyCertificate(HASH1);
      expect(v.issuer).to.equal(addr1.address);
      expect(v.issuedAt).to.equal(BigInt(await networkHelpers.time.latest()));
    });

    it("5. reverts with NotAuthorizedIssuer when an unauthorized account issues", async function () {
      const { verifier, addr2 } = await networkHelpers.loadFixture(deployFixture);
      await expect(verifier.connect(addr2).issueCertificate(HASH1, "Ali Khan", "Blockchain 101")).to.be.revertedWithCustomError(
        verifier,
        "NotAuthorizedIssuer",
      );
    });

    it("6. reverts with CertificateAlreadyExists for a duplicate hash", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(issuedFixture);
      await expect(verifier.connect(addr1).issueCertificate(HASH1, "Someone Else", "Other Course"))
        .to.be.revertedWithCustomError(verifier, "CertificateAlreadyExists")
        .withArgs(HASH1);
      expect(await verifier.totalCertificates()).to.equal(1n);
    });

    it("7. reverts with InvalidHash for a zero hash and EmptyMetadata for empty strings", async function () {
      const { verifier } = await networkHelpers.loadFixture(deployFixture);
      await expect(verifier.issueCertificate(ZERO, "Ali Khan", "Blockchain 101")).to.be.revertedWithCustomError(verifier, "InvalidHash");
      await expect(verifier.issueCertificate(HASH2, "", "Blockchain 101")).to.be.revertedWithCustomError(verifier, "EmptyMetadata");
      await expect(verifier.issueCertificate(HASH2, "Ali Khan", "")).to.be.revertedWithCustomError(verifier, "EmptyMetadata");
    });
  });

  describe("verifying and revoking", function () {
    it("8. verifies a valid certificate with matching metadata", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(issuedFixture);
      const v = await verifier.verifyCertificate(HASH1);
      expect(v.exists).to.equal(true);
      expect(v.isValid).to.equal(true);
      expect(v.revoked).to.equal(false);
      expect(v.revokedAt).to.equal(0n);
      expect(v.issuer).to.equal(addr1.address);
      expect(v.recipientName).to.equal("Ali Khan");
      expect(v.courseTitle).to.equal("Blockchain 101");
    });

    it("9. lets the issuer revoke their own certificate (emits CertificateRevoked, no longer valid)", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(issuedFixture);
      await expect(verifier.connect(addr1).revokeCertificate(HASH1))
        .to.emit(verifier, "CertificateRevoked")
        .withArgs(HASH1, addr1.address, (t: bigint) => t > 0n);
      const v = await verifier.verifyCertificate(HASH1);
      expect(v.exists).to.equal(true);
      expect(v.isValid).to.equal(false);
      expect(v.revoked).to.equal(true);
      expect(v.revokedAt).to.equal(BigInt(await networkHelpers.time.latest()));
    });

    it("10. lets the owner revoke a certificate issued by another issuer", async function () {
      const { verifier, owner } = await networkHelpers.loadFixture(issuedFixture);
      await expect(verifier.connect(owner).revokeCertificate(HASH1))
        .to.emit(verifier, "CertificateRevoked")
        .withArgs(HASH1, owner.address, (t: bigint) => t > 0n);
      expect((await verifier.verifyCertificate(HASH1)).isValid).to.equal(false);
    });

    it("11. reverts with UnauthorizedRevoker when a random account revokes", async function () {
      const { verifier, addr2 } = await networkHelpers.loadFixture(issuedFixture);
      await expect(verifier.connect(addr2).revokeCertificate(HASH1)).to.be.revertedWithCustomError(verifier, "UnauthorizedRevoker");
    });

    it("12. reverts with CertificateAlreadyRevoked when revoking twice", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(issuedFixture);
      await verifier.connect(addr1).revokeCertificate(HASH1);
      await expect(verifier.connect(addr1).revokeCertificate(HASH1))
        .to.be.revertedWithCustomError(verifier, "CertificateAlreadyRevoked")
        .withArgs(HASH1);
    });
  });

  describe("edge cases", function () {
    it("reverts with CertificateNotFound when revoking an unknown hash", async function () {
      const { verifier } = await networkHelpers.loadFixture(deployFixture);
      await expect(verifier.revokeCertificate(HASH2)).to.be.revertedWithCustomError(verifier, "CertificateNotFound").withArgs(HASH2);
    });

    it("reports an unknown hash as not existing and not valid", async function () {
      const { verifier } = await networkHelpers.loadFixture(deployFixture);
      const v = await verifier.verifyCertificate(HASH2);
      expect(v.exists).to.equal(false);
      expect(v.isValid).to.equal(false);
      expect(v.issuer).to.equal(ethers.ZeroAddress);
    });

    it("stops a de-authorized issuer from issuing, but they can still revoke what they issued", async function () {
      const { verifier, addr1 } = await networkHelpers.loadFixture(issuedFixture);
      await expect(verifier.setIssuerAuthorization(addr1.address, false))
        .to.emit(verifier, "IssuerAuthorizationUpdated")
        .withArgs(addr1.address, false);
      await expect(verifier.connect(addr1).issueCertificate(HASH2, "Sara", "Solidity")).to.be.revertedWithCustomError(
        verifier,
        "NotAuthorizedIssuer",
      );
      await expect(verifier.connect(addr1).revokeCertificate(HASH1)).to.emit(verifier, "CertificateRevoked");
    });

    it("does not let one issuer revoke another issuer's certificate", async function () {
      const { verifier, addr1, addr2 } = await networkHelpers.loadFixture(issuedFixture);
      await verifier.setIssuerAuthorization(addr2.address, true);
      await expect(verifier.connect(addr2).revokeCertificate(HASH1)).to.be.revertedWithCustomError(verifier, "UnauthorizedRevoker");
      await expect(verifier.connect(addr1).revokeCertificate(HASH1)).to.emit(verifier, "CertificateRevoked");
    });
  });
});

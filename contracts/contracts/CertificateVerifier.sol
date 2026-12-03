// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title CertificateVerifier
/// @notice Authorized issuers anchor the SHA-256 hash of a certificate file on-chain. Anyone can verify a file by
///         hashing it and looking the hash up; the original issuer (or the contract owner) can revoke it.
/// @dev Every state change emits an event carrying ALL the data the backend needs, so the indexer never has to
///      call back into the contract to rebuild its PostgreSQL tables.
contract CertificateVerifier {
    struct Certificate {
        bytes32 certHash;
        address issuer;
        string recipientName;
        string courseTitle;
        uint256 issuedAt;
        bool revoked;
        uint256 revokedAt;
    }

    address public owner;
    mapping(address => bool) public authorizedIssuers;
    mapping(bytes32 => Certificate) private certificates;
    uint256 public totalCertificates;

    // ---------- events (one per state change) ----------
    event IssuerAuthorizationUpdated(address indexed issuer, bool authorized);
    event CertificateIssued(bytes32 indexed certHash, address indexed issuer, string recipientName, string courseTitle, uint256 issuedAt);
    event CertificateRevoked(bytes32 indexed certHash, address indexed revokedBy, uint256 revokedAt);

    // ---------- custom errors ----------
    error NotOwner();
    error NotAuthorizedIssuer();
    error InvalidHash();
    error EmptyMetadata();
    error CertificateAlreadyExists(bytes32 certHash);
    error CertificateNotFound(bytes32 certHash);
    error CertificateAlreadyRevoked(bytes32 certHash);
    error UnauthorizedRevoker();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyIssuer() {
        if (!authorizedIssuers[msg.sender]) revert NotAuthorizedIssuer();
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedIssuers[msg.sender] = true;
        emit IssuerAuthorizationUpdated(msg.sender, true);
    }

    /// @notice Grant or remove the right to issue certificates. Owner only.
    function setIssuerAuthorization(address issuer, bool authorized) external onlyOwner {
        authorizedIssuers[issuer] = authorized;
        emit IssuerAuthorizationUpdated(issuer, authorized);
    }

    /// @notice Anchor a certificate's SHA-256 hash together with who it was issued to and for what.
    function issueCertificate(bytes32 certHash, string calldata recipientName, string calldata courseTitle) external onlyIssuer {
        if (certHash == bytes32(0)) revert InvalidHash();
        if (bytes(recipientName).length == 0 || bytes(courseTitle).length == 0) revert EmptyMetadata();
        if (certificates[certHash].issuedAt != 0) revert CertificateAlreadyExists(certHash);

        certificates[certHash] = Certificate({
            certHash: certHash,
            issuer: msg.sender,
            recipientName: recipientName,
            courseTitle: courseTitle,
            issuedAt: block.timestamp,
            revoked: false,
            revokedAt: 0
        });
        totalCertificates += 1;
        emit CertificateIssued(certHash, msg.sender, recipientName, courseTitle, block.timestamp);
    }

    /// @notice Revoke a certificate. Only its original issuer or the contract owner may do this.
    function revokeCertificate(bytes32 certHash) external {
        Certificate storage cert = certificates[certHash];
        if (cert.issuedAt == 0) revert CertificateNotFound(certHash);
        if (cert.revoked) revert CertificateAlreadyRevoked(certHash);
        if (msg.sender != cert.issuer && msg.sender != owner) revert UnauthorizedRevoker();

        cert.revoked = true;
        cert.revokedAt = block.timestamp;
        emit CertificateRevoked(certHash, msg.sender, block.timestamp);
    }

    /// @notice Direct on-chain verification. `isValid` is true only for an existing, non-revoked certificate.
    function verifyCertificate(bytes32 certHash)
        external
        view
        returns (
            bool exists,
            bool isValid,
            address issuer,
            string memory recipientName,
            string memory courseTitle,
            uint256 issuedAt,
            bool revoked,
            uint256 revokedAt
        )
    {
        Certificate storage cert = certificates[certHash];
        exists = cert.issuedAt != 0;
        isValid = exists && !cert.revoked;
        return (exists, isValid, cert.issuer, cert.recipientName, cert.courseTitle, cert.issuedAt, cert.revoked, cert.revokedAt);
    }

    /// @notice Helper for frontend role gating.
    function isAuthorizedIssuer(address account) external view returns (bool) {
        return authorizedIssuers[account];
    }
}

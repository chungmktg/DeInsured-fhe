// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, externalEuint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title DeInsured - A decentralized insurance contract using FHE
/// @notice Calculates encrypted insurance premiums and processes claims using FHEVM
/// @dev Uses encrypted risk scores to compute premiums and validate claims
contract DeInsured is SepoliaConfig {
    /// @notice Struct to store user's encrypted policy data
    struct Policy {
        euint64 encryptedRiskScore; // Encrypted risk score provided by user
        euint64 encryptedPremium;   // Computed encrypted premium
        bool hasPolicy;             // Tracks if user has a policy
        bool hasClaimed;            // Tracks if user has filed a claim
    }

    /// @notice Mapping of user addresses to their encrypted policies
    mapping(address => Policy) private policies;

    euint64 private encryptedBasePayout;

    uint64 private constant BASE_PREMIUM = 0.002 ether;

    uint64 private constant MAX_RISK_SCORE = 100;

    uint64 private constant RISK_SCALE_FACTOR = 100;

    event PolicyCreated(address indexed user, euint64 encryptedPremium);
    event ClaimProcessed(address indexed user, euint64 encryptedPayout);

    constructor() {
        encryptedBasePayout = FHE.asEuint64(0.001 ether);
        // Grant FHE access to the contract for encryptedBasePayout
        FHE.allowThis(encryptedBasePayout);
    }

    /// @notice Enrolls a user with their encrypted risk score and calculates premium
    /// @param encryptedRiskScore Encrypted risk score
    /// @param inputProof Proof for encrypted input
    function enroll(externalEuint64 encryptedRiskScore, bytes calldata inputProof) external payable {
        require(msg.value >= BASE_PREMIUM, "Insufficient deposit");
        require(!policies[msg.sender].hasPolicy, "Policy already exists");

        euint64 userRiskScore = FHE.fromExternal(encryptedRiskScore, inputProof);

        // Calculate premium: BASE_PREMIUM * (riskScore / 100) = BASE_PREMIUM * riskScore * 0.01
        // Use multiplication: riskScore * RISK_SCALE_FACTOR, then adjust scaling
        euint64 scaledRisk = FHE.mul(userRiskScore, FHE.asEuint64(RISK_SCALE_FACTOR));
        euint64 encryptedPremium = FHE.mul(scaledRisk, FHE.asEuint64(BASE_PREMIUM));

        // Refund excess payment
        if (msg.value > BASE_PREMIUM) {
            payable(msg.sender).transfer(msg.value - BASE_PREMIUM);
        }

        // Store policy
        policies[msg.sender] = Policy({
            encryptedRiskScore: userRiskScore,
            encryptedPremium: encryptedPremium,
            hasPolicy: true,
            hasClaimed: false
        });

        // Set access control
        FHE.allowThis(userRiskScore);
        FHE.allow(userRiskScore, msg.sender);
        FHE.allowThis(encryptedPremium);
        FHE.allow(encryptedPremium, msg.sender);

        emit PolicyCreated(msg.sender, encryptedPremium);
    }

    /// @notice Files a claim and computes encrypted payout
    /// @param encryptedClaimValue Encrypted claim value
    /// @param inputProof Proof for encrypted input
    /// @return Encrypted payout amount
    function fileClaim(externalEuint64 encryptedClaimValue, bytes calldata inputProof) external returns (euint64) {
        require(policies[msg.sender].hasPolicy, "No policy found");
        require(!policies[msg.sender].hasClaimed, "Claim already filed");

        euint64 claimValue = FHE.fromExternal(encryptedClaimValue, inputProof);

        // Set access control for claimValue
        FHE.allowThis(claimValue);
        FHE.allow(claimValue, msg.sender);

        // Create encrypted zero and set access control
        euint64 encryptedZero = FHE.asEuint64(0);
        FHE.allowThis(encryptedZero);
        FHE.allow(encryptedZero, msg.sender);

        // Validate claim: Check if claimValue > 0
        ebool isClaimValid = FHE.gt(claimValue, encryptedZero);
        euint64 payoutAmount = FHE.select(isClaimValid, encryptedBasePayout, encryptedZero);

        policies[msg.sender].hasClaimed = true;

        // Set access control for payoutAmount
        FHE.allowThis(payoutAmount);
        FHE.allow(payoutAmount, msg.sender);

        emit ClaimProcessed(msg.sender, payoutAmount);

        return payoutAmount;
    }

    /// @notice Retrieves the encrypted premium for the caller
    /// @return The encrypted premium
    function getPremium() external view returns (euint64) {
        require(policies[msg.sender].hasPolicy, "No policy found");
        return policies[msg.sender].encryptedPremium;
    }

    /// @notice Retrieves the encrypted risk score for the caller
    /// @return The encrypted risk score
    function getRiskScore() external view returns (euint64) {
        require(policies[msg.sender].hasPolicy, "No policy found");
        return policies[msg.sender].encryptedRiskScore;
    }

    /// @notice Returns the scaling factor for premium calculation
    /// @return The scaling factor (client must divide premium by this value)
    function getPremiumScalingFactor() external pure returns (uint64) {
        return 10000;
    }

    /// @notice Checks if the caller has already filed a claim
    /// @return True if the caller has filed a claim, false otherwise
    function hasClaimed() external view returns (bool) {
        return policies[msg.sender].hasClaimed;
    }
}
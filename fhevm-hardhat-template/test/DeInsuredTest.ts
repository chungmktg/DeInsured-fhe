import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { DeInsured, DeInsured__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("DeInsured")) as DeInsured__factory;
  const deInsuredContract = (await factory.deploy()) as DeInsured;
  const deInsuredContractAddress = await deInsuredContract.getAddress();

  return { deInsuredContract, deInsuredContractAddress };
}

describe("DeInsured", function () {
  let signers: Signers;
  let deInsuredContract: DeInsured;
  let deInsuredContractAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("This test suite requires FHEVM mock environment, cannot run on Sepolia Testnet");
      this.skip();
    }

    ({ deInsuredContract, deInsuredContractAddress } = await deployFixture());
  });

  it("should fail to enroll with insufficient deposit", async function () {
    const riskScore = 50;
    const encryptedRiskScore = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(riskScore)
      .encrypt();

    await expect(
      deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
        value: ethers.parseEther("0.001"),
      })
    ).to.be.revertedWith("Insufficient deposit");
  });

  it("should enroll user and calculate encrypted premium correctly", async function () {
    const riskScore = 50;
    const basePremium = ethers.parseEther("0.002"); // 2 * 10^15 wei
    const riskScaleFactor = 100;
    // Calculate expected premium: (BASE_PREMIUM * riskScore * RISK_SCALE_FACTOR) / 10000
    const expectedPremium = (basePremium * BigInt(riskScore) * BigInt(riskScaleFactor)) / BigInt(10000);

    const encryptedRiskScore = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(riskScore)
      .encrypt();

    const tx = await deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
      value: basePremium,
    });
    await tx.wait();

    const encryptedPremium = await deInsuredContract.connect(signers.alice).getPremium();
    const decryptedPremium = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPremium,
      deInsuredContractAddress,
      signers.alice
    );

    expect(decryptedPremium).to.eq(expectedPremium);

    const encryptedRisk = await deInsuredContract.connect(signers.alice).getRiskScore();
    const decryptedRisk = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedRisk,
      deInsuredContractAddress,
      signers.alice
    );
    expect(decryptedRisk).to.eq(riskScore);

    await expect(
      deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
        value: basePremium,
      })
    ).to.be.revertedWith("Policy already exists");
  });

  it("should refund excess payment during enrollment", async function () {
    const riskScore = 50;
    const basePremium = ethers.parseEther("0.002");
    const sentValue = ethers.parseEther("0.003");
    const expectedRefund = sentValue - basePremium;

    const balanceBefore = await ethers.provider.getBalance(signers.alice.address);
    const encryptedRiskScore = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(riskScore)
      .encrypt();

    const tx = await deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
      value: sentValue,
    });
    const receipt = await tx.wait();
    const gasUsed = receipt!.gasUsed * receipt!.gasPrice;

    const balanceAfter = await ethers.provider.getBalance(signers.alice.address);
    const expectedBalance = balanceBefore - gasUsed - basePremium;
    expect(balanceAfter).to.eq(expectedBalance);
  });

  it("should process valid claim and prevent duplicate claims", async function () {
    const riskScore = 50;
    const basePremium = ethers.parseEther("0.002");
    const basePayout = ethers.parseEther("0.001");
    const claimValue = 1000;

    // Enroll user
    const encryptedRiskScore = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(riskScore)
      .encrypt();
    await deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
      value: basePremium,
    });

    // File claim
    const encryptedClaimValue = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(claimValue)
      .encrypt();
    const tx = await deInsuredContract
      .connect(signers.alice)
      .fileClaim(encryptedClaimValue.handles[0], encryptedClaimValue.inputProof);
    const receipt = await tx.wait();

    // Parse the ClaimProcessed event to get the encrypted payout
    const event = receipt!.logs
      .map((log) => deInsuredContract.interface.parseLog(log))
      .find((log) => log?.name === "ClaimProcessed");
    expect(event).to.not.be.undefined;
    const encryptedPayout = event!.args.encryptedPayout;

    const decryptedPayout = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPayout,
      deInsuredContractAddress,
      signers.alice
    );
    expect(decryptedPayout).to.eq(basePayout);

    // Attempt duplicate claim
    await expect(
      deInsuredContract
        .connect(signers.alice)
        .fileClaim(encryptedClaimValue.handles[0], encryptedClaimValue.inputProof)
    ).to.be.revertedWith("Claim already filed");
  });

  it("should return zero payout for invalid claim", async function () {
    const riskScore = 50;
    const basePremium = ethers.parseEther("0.002");
    const claimValue = 0;

    // Enroll user
    const encryptedRiskScore = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(riskScore)
      .encrypt();
    await deInsuredContract.connect(signers.alice).enroll(encryptedRiskScore.handles[0], encryptedRiskScore.inputProof, {
      value: basePremium,
    });

    // File claim with zero value
    const encryptedClaimValue = await fhevm
      .createEncryptedInput(deInsuredContractAddress, signers.alice.address)
      .add64(claimValue)
      .encrypt();
    const tx = await deInsuredContract
      .connect(signers.alice)
      .fileClaim(encryptedClaimValue.handles[0], encryptedClaimValue.inputProof);
    const receipt = await tx.wait();

    // Parse the ClaimProcessed event to get the encrypted payout
    const event = receipt!.logs
      .map((log) => deInsuredContract.interface.parseLog(log))
      .find((log) => log?.name === "ClaimProcessed");
    expect(event).to.not.be.undefined;
    const encryptedPayout = event!.args.encryptedPayout;

    const decryptedPayout = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encryptedPayout,
      deInsuredContractAddress,
      signers.alice
    );
    expect(decryptedPayout).to.eq(0);
  });

  it("should return correct premium scaling factor", async function () {
    const scalingFactor = await deInsuredContract.getPremiumScalingFactor();
    expect(scalingFactor).to.eq(10000);
  });
});
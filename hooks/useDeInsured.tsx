"use client";

import { ethers } from "ethers";
import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FhevmInstance } from "@/fhevm/fhevmTypes";
import { GenericStringStorage } from "@/fhevm/GenericStringStorage";

import { DeInsuredAddresses } from "@/abi/DeInsuredAddresses";
import { DeInsuredABI } from "@/abi/DeInsuredABI";

type DeInsuredInfoType = {
  abi: typeof DeInsuredABI.abi;
  address?: `0x${string}`;
  chainId?: number;
  chainName?: string;
};

function getDeInsuredByChainId(chainId: number | undefined): DeInsuredInfoType {
  if (!chainId) {
    return { abi: DeInsuredABI.abi };
  }

  const chainIdStr = chainId.toString() as keyof typeof DeInsuredAddresses;
  const entry = DeInsuredAddresses[chainIdStr];

  if (!entry || !("address" in entry) || entry.address === ethers.ZeroAddress) {
    return { abi: DeInsuredABI.abi, chainId };
  }

  return {
    address: entry?.address as `0x${string}` | undefined,
    chainId: entry?.chainId ?? chainId,
    chainName: entry?.chainName,
    abi: DeInsuredABI.abi,
  };
}

export const useDeInsured = (parameters: {
  instance: FhevmInstance | undefined;
  fhevmDecryptionSignatureStorage: GenericStringStorage;
  eip1193Provider: ethers.Eip1193Provider | undefined;
  chainId: number | undefined;
  ethersSigner: ethers.JsonRpcSigner | undefined;
  ethersReadonlyProvider: ethers.ContractRunner | undefined;
  sameChain: RefObject<(chainId: number | undefined) => boolean>;
  sameSigner: RefObject<(ethersSigner: ethers.JsonRpcSigner | undefined) => boolean>;
}) => {
  const {
    instance,
    fhevmDecryptionSignatureStorage,
    eip1193Provider,
    chainId,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain,
    sameSigner,
  } = parameters;

  // States and Refs
  const [hasPolicy, setHasPolicy] = useState<boolean>(false);
  const [hasClaimed, setHasClaimed] = useState<boolean>(false);
  const [encryptedRiskScore, setEncryptedRiskScore] = useState<string | undefined>(undefined);
  const [encryptedPremium, setEncryptedPremium] = useState<string | undefined>(undefined);
  const [premiumScalingFactor, setPremiumScalingFactor] = useState<number>(10000);
  const [currentTimestamp, setCurrentTimestamp] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isEnrolling, setIsEnrolling] = useState<boolean>(false);
  const [isFilingClaim, setIsFilingClaim] = useState<boolean>(false);
  const [message, setMessage] = useState<string>("");

  const deInsuredRef = useRef<DeInsuredInfoType | undefined>(undefined);
  const isRefreshingRef = useRef<boolean>(isRefreshing);
  const isEnrollingRef = useRef<boolean>(isEnrolling);
  const isFilingClaimRef = useRef<boolean>(isFilingClaim);

  // DeInsured Contract
  const deInsured = useMemo(() => {
    const c = getDeInsuredByChainId(chainId);

    deInsuredRef.current = c;

    if (!c.address) {
      setMessage(`DeInsured deployment not found for chainId=${chainId}.`);
    }

    return c;
  }, [chainId]);

  // isDeployed
  const isDeployed = useMemo(() => {
    if (!deInsured) {
      return undefined;
    }
    return Boolean(deInsured.address) && deInsured.address !== ethers.ZeroAddress;
  }, [deInsured]);

  // canGetState
  const canGetState = useMemo(() => {
    return deInsured.address && ethersReadonlyProvider && eip1193Provider && !isRefreshing;
  }, [deInsured.address, ethersReadonlyProvider, eip1193Provider, isRefreshing]);

  // Refresh Insurance State
  const refreshInsuranceState = useCallback(async () => {
    console.log("[useDeInsured] Starting refreshInsuranceState");
    if (isRefreshingRef.current) {
      console.log("[useDeInsured] Already refreshing, skipping");
      return;
    }

    if (
      !deInsuredRef.current ||
      !deInsuredRef.current?.chainId ||
      !deInsuredRef.current?.address ||
      !ethersReadonlyProvider ||
      !ethersSigner ||
      !eip1193Provider
    ) {
      console.log("[useDeInsured] Missing required parameters for refresh");
      return;
    }

    isRefreshingRef.current = true;
    setIsRefreshing(true);

    const thisChainId = deInsuredRef.current.chainId;
    const thisDeInsuredAddress = deInsuredRef.current.address;

    const thisDeInsuredContract = new ethers.Contract(
      thisDeInsuredAddress,
      deInsuredRef.current.abi,
      ethersReadonlyProvider,
    );

    try {
      const provider = new ethers.BrowserProvider(eip1193Provider);
      const latestBlock = await provider.getBlock("latest");
      const currentTs = latestBlock ? latestBlock.timestamp : 0;
      console.log("[useDeInsured] Current Timestamp:", currentTs);
      setCurrentTimestamp(currentTs);

      const userAddress = await ethersSigner.getAddress();
      console.log("[useDeInsured] User Address:", userAddress);

      // Check policy existence and details
      try {
        const premiumHandle = await thisDeInsuredContract.getPremium({ from: userAddress });
        console.log("[useDeInsured] Encrypted Premium Handle:", premiumHandle);
        setEncryptedPremium(premiumHandle);
        setHasPolicy(true);
      } catch (e) {
        console.log("[useDeInsured] No policy found (getPremium failed):", (e as Error).message);
        setHasPolicy(false);
        setEncryptedPremium(undefined);
      }

      if (hasPolicy) {
        try {
          const riskScoreHandle = await thisDeInsuredContract.getRiskScore({ from: userAddress });
          console.log("[useDeInsured] Encrypted Risk Score Handle:", riskScoreHandle);
          setEncryptedRiskScore(riskScoreHandle);
        } catch (e) {
          console.log("[useDeInsured] Failed to get risk score:", (e as Error).message);
        }

        // Check if claimed using hasClaimed getter
        try {
          const claimed = await thisDeInsuredContract.hasClaimed({ from: userAddress });
          console.log("[useDeInsured] Has Claimed:", claimed);
          setHasClaimed(claimed);
        } catch (e) {
          console.log("[useDeInsured] Failed to get hasClaimed:", (e as Error).message);
          setHasClaimed(false);
        }
      } else {
        setHasClaimed(false);
        setEncryptedRiskScore(undefined);
      }

      const scalingFactor = await thisDeInsuredContract.getPremiumScalingFactor();
      console.log("[useDeInsured] Premium Scaling Factor:", Number(scalingFactor));
      setPremiumScalingFactor(Number(scalingFactor));

      if (sameChain.current(thisChainId) && thisDeInsuredAddress === deInsuredRef.current?.address) {
        console.log("[useDeInsured] States updated successfully");
      }
    } catch (e) {
      console.error("[useDeInsured] State refresh failed:", (e as Error).message);
      setMessage("DeInsured state refresh failed! error=" + (e as Error).message);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
      console.log("[useDeInsured] Refresh completed");
    }
  }, [ethersReadonlyProvider, eip1193Provider, ethersSigner, sameChain]);

  // Auto refresh
  useEffect(() => {
    console.log("[useDeInsured] Triggering auto-refresh");
    refreshInsuranceState();
  }, [refreshInsuranceState]);

  // Listen for PolicyCreated and ClaimProcessed events
  useEffect(() => {
    if (!deInsured.address || !ethersReadonlyProvider) return;

    const contract = new ethers.Contract(
      deInsured.address,
      deInsured.abi,
      ethersReadonlyProvider,
    );

    const userAddress = ethersSigner ? ethersSigner.address.toLowerCase() : undefined;

    // Listen for user's events
    if (userAddress) {
      const policyFilter = contract.filters.PolicyCreated(userAddress);
      contract.on(policyFilter, () => {
        console.log("[useDeInsured] PolicyCreated event received");
        setMessage("Policy created successfully");
        refreshInsuranceState();
      });

      const claimFilter = contract.filters.ClaimProcessed(userAddress);
      contract.on(claimFilter, async () => {
        console.log("[useDeInsured] ClaimProcessed event received");
        setMessage("Claim processed successfully");
        await refreshInsuranceState();
      });
    }

    return () => {
      contract.removeAllListeners("PolicyCreated");
      contract.removeAllListeners("ClaimProcessed");
    };
  }, [deInsured.address, ethersReadonlyProvider, ethersSigner, refreshInsuranceState]);

  // canEnroll
  const canEnroll = useMemo(() => {
    const result = (
      deInsured.address &&
      instance &&
      ethersSigner &&
      !isRefreshing &&
      !isEnrolling &&
      !hasPolicy
    );
    console.log("[useDeInsured] canEnroll:", result);
    return result;
  }, [
    deInsured.address,
    instance,
    ethersSigner,
    isRefreshing,
    isEnrolling,
    hasPolicy,
  ]);

  // canFileClaim
  const canFileClaim = useMemo(() => {
    const result = (
      deInsured.address &&
      ethersSigner &&
      !isRefreshing &&
      !isFilingClaim &&
      hasPolicy &&
      !hasClaimed
    );
    console.log("[useDeInsured] canFileClaim:", result);
    return result;
  }, [
    deInsured.address,
    ethersSigner,
    isRefreshing,
    isFilingClaim,
    hasPolicy,
    hasClaimed,
  ]);

  // Enroll (Create Policy)
  const enroll = useCallback(
    async (clearRiskScore: number, depositAmount: bigint = ethers.parseEther("0.002")) => {
      if (isRefreshingRef.current || isEnrollingRef.current) {
        console.log("[useDeInsured] Already refreshing or enrolling, skipping");
        return;
      }

      if (!deInsured.address || !instance || !ethersSigner || clearRiskScore < 0 || clearRiskScore > 100) {
        setMessage("Invalid risk score (0-100) or missing parameters");
        return;
      }

      const thisChainId = chainId;
      const thisDeInsuredAddress = deInsured.address;
      const thisEthersSigner = ethersSigner;
      const thisDeInsuredContract = new ethers.Contract(
        thisDeInsuredAddress,
        deInsured.abi,
        thisEthersSigner,
      );

      isEnrollingRef.current = true;
      setIsEnrolling(true);
      setMessage(`Starting enrollment with risk score ${clearRiskScore}...`);

      const run = async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));

        const isStale = () =>
          thisDeInsuredAddress !== deInsuredRef.current?.address ||
          !sameChain.current(thisChainId) ||
          !sameSigner.current(thisEthersSigner);

        try {
          const signerAddr = await thisEthersSigner.getAddress();
          const input = instance.createEncryptedInput(thisDeInsuredAddress, signerAddr);
          input.add64(clearRiskScore);
          const enc = await input.encrypt();

          if (isStale()) {
            setMessage(`Ignore enrollment`);
            return;
          }

          setMessage(`Calling enroll...`);

          const tx: ethers.TransactionResponse = await thisDeInsuredContract.enroll(
            enc.handles[0],
            enc.inputProof,
            { value: ethers.parseEther("0.003") }
          );

          setMessage(`Waiting for tx: ${tx.hash}...`);

          const receipt = await tx.wait();
          if (receipt?.status !== 1) {
            throw new Error("Transaction failed");
          }

          setMessage(`Enrollment completed, status=${receipt?.status}. Note: Premium needs /${premiumScalingFactor} off-chain.`);

          if (isStale()) {
            setMessage(`Ignore enrollment`);
            return;
          }

          await refreshInsuranceState();
        } catch (e) {
          console.error("[useDeInsured] Enrollment failed:", (e as Error).message);
          setMessage(`Enrollment Failed! error=${(e as Error).message}`);
          await refreshInsuranceState();
        } finally {
          isEnrollingRef.current = false;
          setIsEnrolling(false);
        }
      };

      run();
    },
    [
      ethersSigner,
      deInsured.address,
      deInsured.abi,
      instance,
      chainId,
      premiumScalingFactor,
      refreshInsuranceState,
      sameChain,
      sameSigner,
    ],
  );

  // File Claim
  const fileClaim = useCallback(
    async (clearClaimValue: number) => {
      if (isRefreshingRef.current || isFilingClaimRef.current) {
        console.log("[useDeInsured] Already refreshing or filing claim, skipping");
        return;
      }

      if (!deInsured.address || !instance || !ethersSigner || clearClaimValue <= 0) {
        setMessage("Invalid claim value (>0) or missing parameters");
        return;
      }

      // Check hasClaimed before sending transaction
      const thisChainId = chainId;
      const thisDeInsuredAddress = deInsured.address;
      const thisEthersSigner = ethersSigner;
      const thisDeInsuredContract = new ethers.Contract(
        thisDeInsuredAddress,
        deInsured.abi,
        thisEthersSigner,
      );
      try {
        const claimed = await thisDeInsuredContract.hasClaimed();
        console.log("[useDeInsured] Has Claimed before fileClaim:", claimed);
        if (claimed) {
          setMessage("Claim already filed");
          setHasClaimed(true);
          return;
        }
      } catch (e) {
        console.error("[useDeInsured] Failed to check hasClaimed:", (e as Error).message);
        setMessage(`Failed to check claim status: ${(e as Error).message}`);
        return;
      }

      isFilingClaimRef.current = true;
      setIsFilingClaim(true);
      setMessage(`Starting claim with value ${clearClaimValue}...`);

      const run = async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));

        const isStale = () =>
          thisDeInsuredAddress !== deInsuredRef.current?.address ||
          !sameChain.current(thisChainId) ||
          !sameSigner.current(thisEthersSigner);

        try {
          const signerAddr = await thisEthersSigner.getAddress();
          const input = instance.createEncryptedInput(thisDeInsuredAddress, signerAddr);
          input.add64(clearClaimValue);
          const enc = await input.encrypt();

          if (isStale()) {
            setMessage(`Ignore claim`);
            return;
          }

          setMessage(`Calling fileClaim...`);

          const tx: ethers.TransactionResponse = await thisDeInsuredContract.fileClaim(
            enc.handles[0],
            enc.inputProof,
          );

          setMessage(`Waiting for tx: ${tx.hash}...`);

          const receipt = await tx.wait();
          if (receipt?.status !== 1) {
            throw new Error("Transaction failed");
          }

          setMessage(`Claim transaction confirmed, refreshing state...`);
          await refreshInsuranceState();

          setMessage(`Claim completed, status=${receipt?.status}. Payout can be decrypted off-chain.`);

          if (isStale()) {
            setMessage(`Ignore claim`);
            return;
          }
        } catch (e) {
          console.error("[useDeInsured] Claim failed:", (e as Error).message);
          setMessage(`Claim Failed! error=${(e as Error).message}`);
          await refreshInsuranceState();
        } finally {
          isFilingClaimRef.current = false;
          setIsFilingClaim(false);
        }
      };

      run();
    },
    [
      ethersSigner,
      deInsured.address,
      deInsured.abi,
      instance,
      chainId,
      refreshInsuranceState,
      sameChain,
      sameSigner,
    ],
  );

  return {
    contractAddress: deInsured.address,
    canGetState,
    canEnroll,
    canFileClaim,
    enroll,
    fileClaim,
    refreshInsuranceState,
    message,
    hasPolicy,
    hasClaimed,
    encryptedRiskScore,
    encryptedPremium,
    premiumScalingFactor,
    currentTimestamp,
    isRefreshing,
    isEnrolling,
    isFilingClaim,
    isDeployed,
  };
};
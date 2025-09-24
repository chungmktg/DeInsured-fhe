
"use client";

import { useFhevm } from "../fhevm/useFhevm";
import { useInMemoryStorage } from "../hooks/useInMemoryStorage";
import { useMetaMaskEthersSigner } from "../hooks/metamask/useMetaMaskEthersSigner";
import { useDeInsured } from "@/hooks/useDeInsured"; // Adjust path
import { errorNotDeployed } from "./ErrorNotDeployed"; // Assume you have this
import { useState } from "react";
import { ethers } from "ethers";

export const DeInsuredDemo = () => {
  const { storage: fhevmDecryptionSignatureStorage } = useInMemoryStorage();
  const {
    provider,
    chainId,
    accounts,
    isConnected,
    connect,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain,
    sameSigner,
    initialMockChains,
  } = useMetaMaskEthersSigner();

  const {
    instance: fhevmInstance,
    status: fhevmStatus,
    error: fhevmError,
  } = useFhevm({
    provider,
    chainId,
    initialMockChains,
    enabled: true,
  });

  const deInsured = useDeInsured({
    instance: fhevmInstance,
    fhevmDecryptionSignatureStorage,
    eip1193Provider: provider,
    chainId,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain,
    sameSigner,
  });

  const [riskScore, setRiskScore] = useState<number>(50); // Default risk score 0-100
  const [claimValue, setClaimValue] = useState<number>(500); // Default claim value

  const buttonClass =
    "inline-flex items-center justify-center rounded-xl bg-black px-4 py-4 font-semibold text-white shadow-sm " +
    "transition-colors duration-200 hover:bg-blue-700 active:bg-blue-800 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 " +
    "disabled:opacity-50 disabled:pointer-events-none";

  const titleClass = "font-semibold text-black text-lg mt-4";

  if (!isConnected) {
    return (
      <div className="mx-auto">
        <button className={buttonClass} disabled={isConnected} onClick={connect}>
          <span className="text-4xl p-6">Connect to MetaMask</span>
        </button>
      </div>
    );
  }

  if (deInsured.isDeployed === false) {
    return errorNotDeployed(chainId);
  }

  const depositAmount = ethers.parseEther("0.002");

  return (
    <div className="grid w-full gap-4">
      <div className="col-span-full mx-20 bg-black text-white">
        <p className="font-semibold text-3xl m-5">
          FHEVM React Minimal Template -{" "}
          <span className="font-mono font-normal text-gray-400">DeInsured.sol</span>
        </p>
      </div>
      <div className="col-span-full mx-20 mt-4 px-5 pb-4 rounded-lg bg-white border-2 border-black">
        <p className={titleClass}>Chain Infos</p>
        {printProperty("ChainId", chainId)}
        {printProperty(
          "Metamask accounts",
          accounts
            ? accounts.length === 0
              ? "No accounts"
              : `{ length: ${accounts.length}, [${accounts[0]}, ...] }`
            : "undefined",
        )}
        {printProperty("Signer", ethersSigner ? ethersSigner.address : "No signer")}
        {printProperty("DeInsured", deInsured.contractAddress)}
        {printProperty("isDeployed", deInsured.isDeployed)}
      </div>
      <div className="col-span-full mx-20">
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-lg bg-white border-2 border-black pb-4 px-4">
            <p className={titleClass}>FHEVM instance</p>
            {printProperty("Fhevm Instance", fhevmInstance ? "OK" : "undefined")}
            {printProperty("Fhevm Status", fhevmStatus)}
            {printProperty("Fhevm Error", fhevmError ?? "No Error")}
          </div>
          <div className="rounded-lg bg-white border-2 border-black pb-4 px-4">
            <p className={titleClass}>Status</p>
            {printProperty("isRefreshing", deInsured.isRefreshing)}
            {printProperty("isEnrolling", deInsured.isEnrolling)}
            {printProperty("isFilingClaim", deInsured.isFilingClaim)}
            {printProperty("canGetState", deInsured.canGetState)}
            {printProperty("canEnroll", deInsured.canEnroll)}
            {printProperty("canFileClaim", deInsured.canFileClaim)}
          </div>
        </div>
      </div>
      <div className="col-span-full mx-20 px-4 pb-4 rounded-lg bg-white border-2 border-black">
        <p className={titleClass}>Policy State</p>
        {printProperty("Has Policy", deInsured.hasPolicy)}
        {printProperty("Has Claimed", deInsured.hasClaimed)}
        {printProperty("Encrypted Risk Score", deInsured.encryptedRiskScore || "N/A")}
        {printProperty("Encrypted Premium (divide by 10000 off-chain)", deInsured.encryptedPremium || "N/A")}
        {printProperty("Premium Scaling Factor", deInsured.premiumScalingFactor)}
        {printProperty("Current Timestamp", deInsured.currentTimestamp)}
      </div>
      <div className="grid grid-cols-3 mx-20 gap-4">
        <button
          className={buttonClass}
          disabled={!deInsured.canGetState}
          onClick={deInsured.refreshInsuranceState}
        >
          {deInsured.canGetState ? "Refresh Policy State" : "DeInsured is not available"}
        </button>
        <div>
          <input
            type="number"
            placeholder="Risk Score (0-100)"
            value={riskScore}
            onChange={(e) => setRiskScore(Number(e.target.value))}
            className="border-2 border-black p-2 rounded mb-2 w-full"
            disabled={!deInsured.canEnroll}
            min="0"
            max="100"
          />
          <button
            className={buttonClass}
            disabled={!deInsured.canEnroll || riskScore < 0 || riskScore > 100}
            onClick={() => deInsured.enroll(riskScore, depositAmount)}
          >
            {deInsured.canEnroll ? "Enroll (Create Policy)" : deInsured.isEnrolling ? "Enrolling..." : "Cannot enroll"}
          </button>
        </div>
        <div>
          <input
            type="number"
            placeholder="Claim Value (>0)"
            value={claimValue}
            onChange={(e) => setClaimValue(Number(e.target.value))}
            className="border-2 border-black p-2 rounded mb-2 w-full"
            disabled={!deInsured.canFileClaim}
            min="1"
          />
          <button
            className={buttonClass}
            disabled={!deInsured.canFileClaim || claimValue <= 0}
            onClick={() => deInsured.fileClaim(claimValue)}
          >
            {deInsured.canFileClaim ? "File Claim" : deInsured.isFilingClaim ? "Filing Claim..." : "Cannot claim"}
          </button>
        </div>
      </div>
      <div className="col-span-full mx-20 p-4 rounded-lg bg-white border-2 border-black">
        {printProperty("Message", deInsured.message)}
      </div>
    </div>
  );
};

// Reuse printProperty and printBooleanProperty from template
function printProperty(name: string, value: unknown) {
  let displayValue: string;

  if (typeof value === "boolean") {
    return printBooleanProperty(name, value);
  } else if (typeof value === "string" || typeof value === "number") {
    displayValue = String(value);
  } else if (typeof value === "bigint") {
    displayValue = String(value);
  } else if (value === null) {
    displayValue = "null";
  } else if (value === undefined) {
    displayValue = "undefined";
  } else if (value instanceof Error) {
    displayValue = value.message;
  } else {
    displayValue = JSON.stringify(value);
  }
  return (
    <p className="text-black">
      {name}: <span className="font-mono font-semibold text-black">{displayValue}</span>
    </p>
  );
}

function printBooleanProperty(name: string, value: boolean) {
  if (value) {
    return (
      <p className="text-black">
        {name}: <span className="font-mono font-semibold text-green-500">true</span>
      </p>
    );
  }

  return (
    <p className="text-black">
      {name}: <span className="font-mono font-semibold text-red-500">false</span>
    </p>
  );
}
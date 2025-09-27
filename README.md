# DeInsured — Confidential Insurance Demo (fhEVM + FHE)

DeInsured is a privacy-preserving insurance demo built for the fhEVM (Fully Homomorphic Encryption Virtual Machine).
It shows how an insurance-style smart contract can store and process sensitive inputs (risk scores, premiums, claim values) in encrypted form on-chain while preserving correctness and auditability.

This repository includes:

DeInsured.sol — the Solidity smart contract (fhEVM-enabled) that manages confidential insurance policies and claims.

useDeInsured.tsx — React hook that wraps contract interactions and state logic.

DeInsuredDemo.tsx — minimal React/Next UI to interact with the contract.

Supporting FHE / fhEVM utilities used by the UI to create encrypted inputs and handle decryption flows.

# Project overview

DeInsured demonstrates a confidential policy workflow:

A user enrolls (creates a policy) by submitting an encrypted risk score and paying a deposit.

The contract computes/stores encrypted premium information (on-chain handles) and emits a PolicyCreated event.

A user may later file a claim by submitting an encrypted claim value. The contract records the encrypted claim and emits a ClaimProcessed event when processed.

Sensitive numeric values (risk score, premium, payout) remain encrypted on-chain; only authorized off-chain parties (or the policy owner with proper decryption flow) can decrypt these values.

This pattern keeps financial or health-related numbers confidential while still using blockchain primitives for integrity and eventing.


# How to use the demo UI

1. Connect wallet

Click Connect to MetaMask.

After connecting, the UI shows chain ID, connected account, contract address (if deployed), and FHEVM status.

2. Refresh policy state

Click Refresh Policy State to retrieve:

whether the user has an existing policy,

encrypted premium handle,

encrypted risk score handle,

premium scaling factor,

whether the user has already filed a claim.

3. Enroll (create policy)

Input a Risk Score (0–100) (clear number for local encryption).

Input a Deposit Amount (wei) (this ETH is sent with the transaction).

Click Enroll (Create Policy).

UI will:

create an encrypted input with the risk score (via the fhEVM instance),

call contract enroll(handles[0], proof, { value }),

wait for tx confirmation, then refresh state.

Note: UI displays a message like Enrollment completed... Note: Premium needs /<premiumScalingFactor> off-chain. — the premium stored on-chain may be represented with scaled units (see contract's scaling factor).

4. File Claim

Enter Claim Value (>0) (clear number encrypted by client).

Click File Claim.

UI first checks hasClaimed on-chain, then:

creates encrypted input for the claim value,

calls fileClaim(handles[0], proof),

waits for confirmation and refreshes state.

After claim processed, payout decryption typically occurs off-chain.

5. Messages & status

UI shows live message updates: transaction pending/confirmed/fail states and any error messages.

Buttons are enabled/disabled automatically according to canEnroll, canFileClaim, and canGetState flags.

## Install

1. Clone this repository.
2. From the repo root, run:

```sh
npm install
```

## Quickstart

1. Setup your hardhat environment variables:

Follow the detailed instructions in the [FHEVM documentation](https://docs.zama.ai/protocol/solidity-guides/getting-started/setup#set-up-the-hardhat-configuration-variables-optional) to setup `MNEMONIC` + `INFURA_API_KEY` Hardhat environment variables

2. Start a local Hardhat node (new terminal):

```sh
# Default RPC: http://127.0.0.1:8545  | chainId: 31337
npm run hardhat-node
```

3. Launch the frontend in mock mode:

```sh
npm run dev:mock
```

4. Start your browser with the Metamask extension installed and open http://localhost:3000

5. Open the Metamask extension to connect to the local Hardhat node
   i. Select Add network.
   ii. Select Add a network manually.
   iii. Enter your Hardhat Network RPC URL, http://127.0.0.1:8545 (or http://localhost:8545).
   iv. Enter your Hardhat Network chain ID, 31337 (or 0x539 in hexadecimal format).

## Run on Sepolia

1. Deploy your contract on Sepolia Testnet

```sh
npm run deploy:sepolia
```

2. In your browser open `http://localhost:3000`

3. Open the Metamask extension to connect to the Sepolia network


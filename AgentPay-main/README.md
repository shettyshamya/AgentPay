# MST AgentPay 🚀

**Decentralized AI. Zero Subscriptions. Stream specialized AI agents using an on-chain Web3 Escrow Vault.**

MST AgentPay is a decentralized Web2.5 platform that replaces rigid AI SaaS subscriptions with pay-as-you-go crypto micro-billing. By utilizing an Escrow Vault on the MST Testnet, users can execute high-speed, streaming AI prompts with zero per-transaction gas overhead.

## ✨ Core Features

* **Smart Escrow Vault:** Solves Web3 "MetaMask fatigue." Users deposit $MSTC once and stream thousands of AI prompts without signing individual transactions.
* **Dual-Engine AI Routing:** Sub-200ms Server-Sent Events (SSE) token streaming. Defaults to **Gemini 1.5 Flash** with an automated failover to **Groq (LLaMA 3.1 8B)** to guarantee uptime.
* **Specialized Agent Store:** Hire task-specific agents (Code Auditors, Contract Red-Flaggers, Data Analysts) with dynamic micro-pricing per prompt.
* **Cryptographic SIWE Auth:** Binds standard JWT backend sessions to cryptographically verified Web3 wallet addresses using `personal_sign`.
* **Financial Audit Ledger:** A transparent, scrollable, and CSV-exportable dashboard that logs every micro-deduction and timestamped prompt snippet.
* **Native Document Parsing:** Securely attach `.pdf`, `.sol`, `.csv`, and `.txt` files directly to your AI prompts.

## 🏗️ Tech Stack

* **Frontend:** React, Vite, TailwindCSS, Ethers.js v6
* **Backend:** Node.js, Express, PostgreSQL, Ethers.js
* **AI Infrastructure:** Google Generative AI SDK, Groq SDK
* **Blockchain:** Solidity (Deployed on MST Testnet)

## 🔗 Smart Contract Info
* **Network:** MST Testnet
* **Escrow Vault Address:** `0x9B85E0F2f86E0dFdc54393A5Ad69af22551dD400`

## 🚀 Local Setup & Installation

### 1. Database Setup
Ensure PostgreSQL is installed. Create a database and run the schema provided in `database.sql` to initialize the `users`, `chat_history`, and `threads` tables.

### 2. Backend Initialization
Open a terminal and navigate to the backend directory:
```bash
cd agentpay-backend
npm install

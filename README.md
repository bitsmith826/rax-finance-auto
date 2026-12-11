# RaxFinance Reward Center Automation

Automated Node.js CLI client for the RaxFinance Reward Center (`https://app.rax.finance/rewards/#rewards`), built by inspecting the live frontend bundle and API contract.

## Disclaimer

> **Educational Purpose Only:** This project is provided strictly for educational and research purposes to demonstrate wallet-signature authentication, API automation, and on-chain contract interaction. It is provided "as is" without warranty of any kind. You are solely responsible for securing your private keys, complying with applicable terms of service, and any actions taken using this software.

## Features

- **Wallet Signature Authentication:** Signs the `RAX Finance Login Request` message and authenticates via `POST /auth/login`.
- **Daily Check-In:** Automatically checks `canSignInToday` and submits `POST /waitlist/task/sign-in`.
- **Campaign Tasks:** Fetches `/task/task-list` and `/task/task-progress` and completes ready social tasks via `POST /task/complete-task`.
- **Waitlist Tasks:** Optional quiz submission (`/waitlist/task/submit-quiz`) and social follow/repost verification.
- **Box Opening & On-Chain Claim (Optional):** Calls `/waitlist/task/open-box` and optionally mints the fragment on BSC (`0x14361778A49f7Ca1BBAA05C54644697AdF926613`).
- **Multi-Wallet Support & Resilience:** Reads private keys or mnemonic phrases from `pkey.txt`, skips invalid lines with line-number warnings, retries transient HTTP/network errors with exponential backoff, handles `SIGINT` cleanly, and prints an ANSI summary table.

## Prerequisites

- [Node.js](https://nodejs.org/) v18 or newer

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `pkey.txt` from the example:
   ```bash
   cp pkey.txt.example pkey.txt
   ```
   Add one EVM private key (with or without `0x` prefix) or mnemonic phrase per line. Blank lines and lines starting with `#` are ignored; invalid lines are skipped with a warning.

3. (Optional) Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Available options in `.env`:
   - `REFERRAL_CODE`: Optional referral code for new wallet logins.
   - `BSC_RPC_URL`: BSC Mainnet HTTP/HTTPS RPC URL (default: `https://bsc-dataseed.bnbchain.org`).
   - `AUTO_CHECKIN`: Enable daily check-in (`true` / `false`, default `true`).
   - `AUTO_QUIZ`: Enable preference quiz submission (`true` / `false`, default `true`).
   - `AUTO_WAITLIST_SOCIAL`: Enable waitlist X follow/repost verification (`true` / `false`, default `true`).
   - `AUTO_CAMPAIGN_TASKS`: Enable ready non-evidence campaign tasks (`true` / `false`, default `true`).
   - `AUTO_OPEN_BOX`: Enable opening reward boxes (`true` / `false`, default `false`).
   - `AUTO_CLAIM_ONCHAIN`: Enable minting opened fragments on BSC (`true` / `false`, default `false`).
   - `DELAY_MIN_MS` / `DELAY_MAX_MS`: Randomized delay range in milliseconds between wallets/tasks (defaults: `1500`–`3500`).

4. Run:
   ```bash
   npm start
   ```

5. Syntax check:
   ```bash
   npm run check
   ```

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Wallet } from 'ethers';

function parseBool(val, fallback) {
  if (val === undefined || val === '') return fallback;
  return String(val).trim().toLowerCase() === 'true';
}

function parseNum(val, fallback) {
  if (val === undefined || String(val).trim() === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const config = {
  apiBaseUrl: 'https://api.rax.finance',
  appOrigin: 'https://app.rax.finance',
  referralCode: (process.env.REFERRAL_CODE || '').trim() || undefined,
  bscRpcUrl: (process.env.BSC_RPC_URL || '').trim() || 'https://bsc-dataseed.bnbchain.org',
  autoCheckIn: parseBool(process.env.AUTO_CHECKIN, true),
  autoQuiz: parseBool(process.env.AUTO_QUIZ, true),
  autoWaitlistSocial: parseBool(process.env.AUTO_WAITLIST_SOCIAL, true),
  autoCampaignTasks: parseBool(process.env.AUTO_CAMPAIGN_TASKS, true),
  autoOpenBox: parseBool(process.env.AUTO_OPEN_BOX, false),
  autoClaimOnchain: parseBool(process.env.AUTO_CLAIM_ONCHAIN, false),
  delayMinMs: parseNum(process.env.DELAY_MIN_MS, 1500),
  delayMaxMs: parseNum(process.env.DELAY_MAX_MS, 3500),
};

export function loadPrivateKeys(
  filePath = path.resolve(process.cwd(), 'pkey.txt'),
  { onInvalid } = {}
) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing pkey.txt at ${filePath}. Copy pkey.txt.example to pkey.txt and add your private keys.`);
  }

  const rawLines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const keys = [];
  let nonEmptyCount = 0;

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNumber = i + 1;
    const entry = rawLines[i].trim();
    if (!entry || entry.startsWith('#')) {
      continue;
    }
    nonEmptyCount += 1;

    if (entry.includes(' ')) {
      try {
        const wallet = Wallet.fromPhrase(entry);
        keys.push(wallet.privateKey);
      } catch {
        onInvalid?.({ line: lineNumber, reason: 'Invalid mnemonic phrase' });
      }
      continue;
    }

    const normalized = (entry.startsWith('0x') || entry.startsWith('0X'))
      ? `0x${entry.slice(2)}`
      : `0x${entry}`;

    if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
      onInvalid?.({ line: lineNumber, reason: 'Invalid private key format (expected 64 hex chars)' });
      continue;
    }

    try {
      const wallet = new Wallet(normalized);
      keys.push(wallet.privateKey);
    } catch {
      onInvalid?.({ line: lineNumber, reason: 'Invalid private key value' });
    }
  }

  if (nonEmptyCount === 0) {
    throw new Error('pkey.txt contains no private keys.');
  }
  if (keys.length === 0) {
    throw new Error('pkey.txt contains no valid private keys.');
  }

  return keys;
}

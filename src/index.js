import { Wallet } from 'ethers';
import { config, loadPrivateKeys } from './config.js';
import { RaxClient, sanitizeErrorMessage } from './raxApi.js';
import { claimFragmentOnChain } from './bsc.js';
import * as log from './logger.js';

let interrupted = false;
let sleepWake = null;

function sleep(ms) {
  if (interrupted || ms <= 0) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      sleepWake = null;
      resolve();
    }, ms);
    sleepWake = () => {
      clearTimeout(timer);
      sleepWake = null;
      resolve();
    };
  });
}

function randomDelayMs() {
  const min = config.delayMinMs;
  const max = Math.max(min, config.delayMaxMs);
  return Math.floor(min + Math.random() * (max - min + 1));
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

async function processWallet(privateKey, index, total) {
  const summary = {
    address: `Wallet #${index}`,
    checkIn: '-',
    streak: '-',
    boxes: '-',
    tasksDone: '-',
    error: null,
  };

  try {
    const wallet = new Wallet(privateKey);
    const client = new RaxClient(wallet, {
      baseUrl: config.apiBaseUrl,
      referralCode: config.referralCode,
    });
    summary.address = client.address;

    log.walletHeader(index, total, client.address);

    await client.login();
    log.ok('Auth', 'Signed in via wallet signature');

    let userInfo = await client.getUserInfo();
    if (!isPlainObject(userInfo)) {
      throw new Error('Malformed user profile payload');
    }

    summary.streak = userInfo.totalSignCount ?? 0;
    summary.boxes = userInfo.boxBalance ?? 0;
    log.info(
      'Profile',
      `Status: ${userInfo.status || 'UNKNOWN'} | Streak: ${summary.streak} | Boxes: ${summary.boxes}`
    );

    if (config.autoCheckIn && !interrupted) {
      if (userInfo.canSignInToday) {
        try {
          await client.checkIn();
          const refreshed = await client.getUserInfo();
          if (isPlainObject(refreshed)) {
            userInfo = refreshed;
          }
          summary.streak = userInfo.totalSignCount ?? summary.streak;
          summary.boxes = userInfo.boxBalance ?? summary.boxes;
          summary.checkIn = 'DONE';
          log.ok('Check-In', `Success! Streak: ${summary.streak} | Boxes: ${summary.boxes}`);
        } catch (err) {
          summary.checkIn = 'FAIL';
          log.warn('Check-In', err.message);
        }
      } else {
        summary.checkIn = 'ALREADY';
        log.info('Check-In', 'Already checked in today');
      }
    }

    if (config.autoQuiz && userInfo.hasSubmittedQuiz === false && !interrupted) {
      try {
        await client.submitQuiz();
        log.ok('Quiz', 'Submitted preference quiz');
      } catch (err) {
        log.warn('Quiz', err.message);
      }
    }

    if (config.autoWaitlistSocial && !interrupted) {
      if (userInfo.hasVerifiedFollow === false) {
        try {
          await client.verifyFollow();
          log.ok('Waitlist', 'Verified X follow task');
        } catch (err) {
          log.warn('Waitlist', `Follow: ${err.message}`);
        }
      }
      if (userInfo.hasVerifiedRetweet === false && !interrupted) {
        try {
          await client.verifyRepost();
          log.ok('Waitlist', 'Verified X repost task');
        } catch (err) {
          log.warn('Waitlist', `Repost: ${err.message}`);
        }
      }
    }

    if (config.autoCampaignTasks && !interrupted) {
      try {
        const tasks = await client.getCampaignTasks();
        if (!Array.isArray(tasks)) {
          throw new Error('Malformed campaign tasks payload');
        }
        const ready = tasks.filter(t => t && t.status === 'ready' && !t.evidence);
        const evidenceTasks = tasks.filter(t => t && t.status === 'ready' && t.evidence);
        let completedCount = 0;

        if (ready.length === 0) {
          log.info('Campaign', `No ready non-evidence tasks (total: ${tasks.length})`);
        } else {
          for (const task of ready) {
            if (interrupted) break;
            await sleep(randomDelayMs());
            if (interrupted) break;
            try {
              await client.completeCampaignTask(task.id);
              completedCount += 1;
              log.ok('Task', `#${task.id} ${task.title}`);
            } catch (err) {
              log.warn('Task', `#${task.id} ${task.title} -> ${err.message}`);
            }
          }
        }
        if (evidenceTasks.length > 0) {
          log.info('Campaign', `${evidenceTasks.length} task(s) require manual X post URL verification`);
        }
        summary.tasksDone = `${completedCount}/${ready.length}`;
      } catch (err) {
        log.warn('Campaign', err.message);
      }
    }

    if (config.autoOpenBox && Number(summary.boxes) > 0 && !interrupted) {
      try {
        const claim = await client.openBox();
        if (!isPlainObject(claim) || claim.tokenId === undefined || typeof claim.claimId !== 'string' || !claim.claimId) {
          throw new Error('Malformed open-box claim payload');
        }
        log.ok('Open Box', `Claimed Fragment #${claim.tokenId} (claimId: ${claim.claimId.slice(0, 12)}...)`);
        if (config.autoClaimOnchain && !interrupted) {
          const txRes = await claimFragmentOnChain(privateKey, config.bscRpcUrl, claim);
          if (txRes?.alreadyUsed) {
            log.info('BSC Claim', 'Claim already used on-chain');
          } else {
            log.ok('BSC Claim', `Minted Fragment #${claim.tokenId} | tx: ${txRes?.txHash || 'unknown'}`);
          }
        }
      } catch (err) {
        log.warn('Open Box', err.message);
      }
    }
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(err?.message || 'Wallet processing failed', [privateKey]);
    summary.error = safeMsg;
    log.fail('Error', safeMsg);
  }

  console.log('');
  return summary;
}

function registerSignalHandlers() {
  const onSignal = signal => {
    if (interrupted) {
      console.log('');
      log.fail('Signal', `Received second ${signal}, exiting immediately.`);
      process.exit(130);
    }
    interrupted = true;
    process.exitCode = 130;
    console.log('');
    log.warn('Signal', `Received ${signal}, stopping after current step and printing summary...`);
    sleepWake?.();
  };

  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  process.on('unhandledRejection', reason => {
    const msg = sanitizeErrorMessage(reason instanceof Error ? reason.message : String(reason));
    log.fail('Unhandled', msg);
    process.exitCode = 1;
  });

  process.on('uncaughtException', err => {
    const msg = sanitizeErrorMessage(err?.message || String(err));
    log.fail('Uncaught', msg);
    process.exitCode = 1;
  });
}

async function main() {
  registerSignalHandlers();
  log.banner();

  const keys = loadPrivateKeys(undefined, {
    onInvalid: ({ line, reason }) => {
      log.warn('Config', `Skipping pkey.txt line ${line}: ${reason}`);
    },
  });
  log.info('Config', `Loaded ${keys.length} valid wallet(s) from pkey.txt`);
  console.log('');

  const results = [];
  try {
    for (let i = 0; i < keys.length; i += 1) {
      if (interrupted) break;
      const res = await processWallet(keys[i], i + 1, keys.length);
      results.push(res);
      if (i < keys.length - 1 && !interrupted) {
        await sleep(randomDelayMs());
      }
    }
  } finally {
    if (results.length > 0) {
      log.printSummary(results);
    }
  }
}

main().catch(err => {
  log.fail('Fatal', sanitizeErrorMessage(err?.message || String(err)));
  process.exitCode = 1;
});

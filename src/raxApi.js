import axios from 'axios';
import { getAddress } from 'ethers';

const SOCIAL_TYPES = new Set([
  'twitter-follow',
  'twitter-retweet',
  'twitter-repost',
  'twitter-quote',
  'twitter-comment',
  'twitter-share',
  'twitter-text',
  'twitter-hashtag',
  'twitter-verify',
  'twiiter-verify',
  'telegram-join',
  'telegram-jump',
  'telegram-share',
]);

const RETRYABLE_NET_CODES = new Set([
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ERR_NETWORK',
  'ECONNREFUSED',
  'EHOSTUNREACH',
]);

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function sanitizeErrorMessage(raw, secrets = []) {
  let msg = String(raw || 'Unknown error').replace(/\s+/g, ' ').trim();
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) {
      msg = msg.split(secret).join('[REDACTED]');
    }
  }
  msg = msg
    .replace(/\b(jwt|bearer)\s+[A-Za-z0-9\-_.=]+/gi, '$1 [REDACTED]')
    .replace(/(authorization\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]');
  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg;
}

function isRetryableError(err) {
  if (!err.response) {
    return !err.code || RETRYABLE_NET_CODES.has(err.code);
  }
  const status = err.response.status;
  return status === 408 || status === 429 || (status >= 500 && status < 600);
}

function getRetryDelayMs(attempt, err) {
  const retryAfter = err?.response?.headers?.['retry-after'];
  if (retryAfter !== undefined) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 30000);
    }
  }
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(1000 * (2 ** attempt) + jitter, 15000);
}

export function buildLoginMessage(address) {
  const checksummed = getAddress(address);
  return `RAX Finance Login Request

Wallet: ${checksummed}

This message is used only for authentication.
It does NOT cost gas and does NOT perform any blockchain transaction.
Sign only if you trust rax.finance.
`;
}

export class RaxClient {
  constructor(wallet, { baseUrl = 'https://api.rax.finance', referralCode } = {}) {
    this.wallet = wallet;
    this.address = getAddress(wallet.address);
    this.referralCode = referralCode;
    this.token = null;
    this.http = axios.create({
      baseURL: baseUrl,
      timeout: 20000,
      headers: {
        Accept: 'application/json',
        Origin: 'https://app.rax.finance',
        Referer: 'https://app.rax.finance/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
  }

  _secrets() {
    const list = [];
    if (this.token) list.push(this.token);
    if (this.wallet?.privateKey) {
      list.push(this.wallet.privateKey);
      list.push(this.wallet.privateKey.replace(/^0x/i, ''));
    }
    return list;
  }

  _sanitize(raw) {
    return sanitizeErrorMessage(raw, this._secrets());
  }

  async request(method, path, body, { maxRetries = 3 } = {}) {
    const headers = {};
    if (this.token) {
      headers.Authorization = `jwt ${this.token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const res = await this.http.request({
          method,
          url: path,
          headers,
          data: body,
        });
        const payload = res?.data;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          const err = new Error(this._sanitize(`${path}: Invalid JSON response from server`));
          err.code = 'INVALID_RESPONSE';
          throw err;
        }
        if (payload.code !== 200 || payload.data === false) {
          const rawMsg = typeof payload.message === 'string' && payload.message.trim()
            ? payload.message
            : `API rejected ${path}`;
          const err = new Error(this._sanitize(rawMsg));
          err.code = payload.code ?? 'API_ERROR';
          throw err;
        }
        return payload.data;
      } catch (err) {
        if (err.code === 'INVALID_RESPONSE' || err.code === 'API_ERROR' || (typeof err.code === 'number' && !err.response)) {
          throw err;
        }

        if (attempt < maxRetries && isRetryableError(err)) {
          await sleep(getRetryDelayMs(attempt, err));
          continue;
        }

        if (err.response) {
          const data = err.response.data;
          const serverMsg = (data && typeof data === 'object' && typeof data.message === 'string' && data.message.trim())
            ? data.message
            : `HTTP ${err.response.status}`;
          const wrapped = new Error(this._sanitize(`${path}: ${serverMsg}`));
          wrapped.code = err.response.status;
          throw wrapped;
        }

        const wrapped = new Error(this._sanitize(`${path}: ${err.message || 'Network error'}`));
        wrapped.code = err.code || 'NETWORK_ERROR';
        throw wrapped;
      }
    }
  }

  async login() {
    const message = buildLoginMessage(this.address);
    const signature = await this.wallet.signMessage(message);
    const body = {
      address: this.address,
      message,
      signature,
    };
    if (this.referralCode) {
      body.referralCode = this.referralCode;
    }
    const data = await this.request('POST', '/auth/login', body);
    if (typeof data?.token !== 'string' || !data.token.trim()) {
      throw new Error('Reward service did not return a JWT token');
    }
    this.token = data.token;
    return this.token;
  }

  async getUserInfo() {
    const path = this.referralCode
      ? `/user/userinfo?${new URLSearchParams({ ref: this.referralCode })}`
      : '/user/userinfo';
    return this.request('GET', path);
  }

  async checkIn() {
    return this.request('POST', '/waitlist/task/sign-in', {});
  }

  async submitQuiz(answers = {
    q1: 'Real Estate RWA',
    q2: 'Stable Yield',
    q3: 'Twitter/X',
  }) {
    return this.request('POST', '/waitlist/task/submit-quiz', answers);
  }

  async verifyFollow() {
    return this.request('POST', '/waitlist/task/verify/follow', {});
  }

  async verifyRepost() {
    return this.request('POST', '/waitlist/task/verify/retweet', {});
  }

  async openBox() {
    return this.request('POST', '/waitlist/task/open-box', {});
  }

  async confirmForge() {
    return this.request('POST', '/user/forgeNft', {});
  }

  async getCampaignTasks(now = Date.now()) {
    const [groups, progress] = await Promise.all([
      this.request('GET', '/task/task-list'),
      this.request('GET', '/task/task-progress'),
    ]);

    const byId = new Map(
      (Array.isArray(progress) ? progress : [])
        .filter(row => Number.isSafeInteger(row?.taskId))
        .map(row => [row.taskId, row])
    );

    const tasks = new Map();
    if (groups && typeof groups === 'object') {
      for (const group of Object.values(groups)) {
        if (!Array.isArray(group?.list)) continue;
        for (const item of group.list) {
          if (
            !Number.isSafeInteger(item?.id) ||
            item.id <= 0 ||
            typeof item.content !== 'string' ||
            !item.content.trim() ||
            !SOCIAL_TYPES.has(item.taskType) ||
            tasks.has(item.id)
          ) {
            continue;
          }
          if (item.endAt > 0 && item.endAt <= now) continue;

          const result = byId.get(item.id);
          const completed = result?.completed;
          const status = item.isFinished === 1 || completed === 1
            ? 'done'
            : completed === 3
              ? 'pending'
              : 'ready';

          const evidence = item.taskType === 'twitter-verify' || item.taskType === 'twiiter-verify';
          tasks.set(item.id, {
            id: item.id,
            title: item.content.trim(),
            taskType: item.taskType,
            evidence,
            lockReason: item.isUnlock === 1 ? '' : (item.lockReason ?? ''),
            status,
          });
        }
      }
    }
    return [...tasks.values()];
  }

  async completeCampaignTask(taskId) {
    return this.request('POST', '/task/complete-task', { taskId });
  }
}

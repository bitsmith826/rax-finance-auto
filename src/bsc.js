import { Contract, JsonRpcProvider, Wallet } from 'ethers';

export const FRAGMENTS_CONTRACT = '0x14361778A49f7Ca1BBAA05C54644697AdF926613';
export const FORGE_NFT_CONTRACT = '0x9Cc43a4b116f17b423F8F3F6b45DC0Ad0afB1Efc';

const FRAGMENTS_ABI = [
  'function balanceOfBatch(address[] accounts, uint256[] ids) view returns (uint256[])',
  'function isClaimUsed(bytes32 claimId) view returns (bool)',
  'function claim(bytes32 claimId, uint256 tokenId, address recipient, bytes signature)',
];

function validateRpcUrl(rpcUrl) {
  let parsed;
  try {
    parsed = new URL(rpcUrl);
  } catch {
    throw new Error('Invalid BSC_RPC_URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('BSC_RPC_URL must use http or https protocol');
  }
}

function validateClaim(claim) {
  if (!claim || typeof claim !== 'object') {
    throw new Error('Malformed claim payload');
  }
  if (typeof claim.claimId !== 'string' || !claim.claimId.trim()) {
    throw new Error('Claim payload missing claimId');
  }
  if (claim.tokenId === undefined || claim.tokenId === null || String(claim.tokenId).trim() === '') {
    throw new Error('Claim payload missing tokenId');
  }
  if (typeof claim.recipient !== 'string' || !claim.recipient.trim()) {
    throw new Error('Claim payload missing recipient');
  }
  if (typeof claim.signature !== 'string' || !claim.signature.trim()) {
    throw new Error('Claim payload missing signature');
  }
  let tokenId;
  try {
    tokenId = BigInt(claim.tokenId);
  } catch {
    throw new Error('Claim payload has invalid tokenId');
  }
  return {
    claimId: claim.claimId,
    tokenId,
    recipient: claim.recipient,
    signature: claim.signature,
  };
}

function formatBscError(err, privateKey) {
  if (err?.code === 'INSUFFICIENT_FUNDS') {
    return 'Insufficient BNB balance for gas fees';
  }
  if (err?.code === 'CALL_EXCEPTION') {
    return err.reason ? `Contract reverted: ${err.reason}` : 'Contract call reverted on-chain';
  }
  if (err?.code === 'NETWORK_ERROR' || err?.code === 'SERVER_ERROR' || err?.code === 'TIMEOUT') {
    return 'BSC RPC request failed or timed out';
  }
  let msg = String(err?.shortMessage || err?.reason || err?.message || 'Unknown BSC error')
    .replace(/\s+/g, ' ')
    .trim();
  if (typeof privateKey === 'string' && privateKey.length > 0) {
    msg = msg.split(privateKey).join('[REDACTED]');
    msg = msg.split(privateKey.replace(/^0x/i, '')).join('[REDACTED]');
  }
  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg;
}

export async function claimFragmentOnChain(privateKey, rpcUrl, claim) {
  validateRpcUrl(rpcUrl);
  const validated = validateClaim(claim);

  const provider = new JsonRpcProvider(rpcUrl);
  try {
    const signer = new Wallet(privateKey, provider);
    const contract = new Contract(FRAGMENTS_CONTRACT, FRAGMENTS_ABI, signer);

    const used = await contract.isClaimUsed(validated.claimId);
    if (used) {
      return { alreadyUsed: true, txHash: null };
    }

    const tx = await contract.claim(
      validated.claimId,
      validated.tokenId,
      validated.recipient,
      validated.signature
    );
    const receipt = await tx.wait(1, 60_000);
    if (!receipt) {
      throw new Error('Transaction confirmation timed out');
    }
    if (receipt.status === 0) {
      throw new Error(`Transaction reverted on-chain (tx: ${receipt.hash || 'unknown'})`);
    }
    if (!receipt.hash) {
      throw new Error('Transaction receipt missing hash');
    }
    return { alreadyUsed: false, txHash: receipt.hash };
  } catch (err) {
    throw new Error(formatBscError(err, privateKey));
  } finally {
    provider.destroy();
  }
}

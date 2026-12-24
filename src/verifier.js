/**
 * Payment verification for Arbitrum One Native USDC:
 *  Mode A: Direct on-chain Arbitrum tx hash (`X-Arbitrum-Tx-Hash`) verified via JSON-RPC `eth_getTransactionReceipt`.
 *          Zero facilitator dependency, zero gas cost to server, immediate finality on Arbitrum One (~250ms).
 *  Mode B: Standard x402 `PAYMENT-SIGNATURE` / `X-PAYMENT` header delegated to a configured x402 Facilitator `/verify` + `/settle`.
 *
 * Includes replay protection store (in-memory or JSON file backed).
 */

import fs from "node:fs";
import path from "node:path";
import {
  ARBITRUM_USDC_ADDRESS,
  DEFAULT_ARBITRUM_RPC,
  ERC20_TRANSFER_TOPIC,
  FALLBACK_ARBITRUM_RPCS,
  normalizeAddress,
  padTopicAddress,
} from "./x402.js";

export class ReplayStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.used = new Map(); // key -> { usedAt, amount, payer }
    if (filePath && fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
        for (const [k, v] of Object.entries(raw)) {
          this.used.set(k.toLowerCase(), v);
        }
      } catch {
        // Ignore corrupted cache on boot
      }
    }
  }

  has(key) {
    return this.used.has(String(key).toLowerCase());
  }

  markUsed(key, meta) {
    const k = String(key).toLowerCase();
    this.used.set(k, { ...meta, usedAt: new Date().toISOString() });
    if (this.filePath) {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(
        this.filePath,
        JSON.stringify(Object.fromEntries(this.used.entries()), null, 2),
        "utf8"
      );
    }
  }
}

export async function jsonRpc(rpcUrl, method, params = [], fetchImpl = fetch) {
  const candidates = Array.isArray(rpcUrl)
    ? rpcUrl
    : rpcUrl && rpcUrl !== DEFAULT_ARBITRUM_RPC
      ? [rpcUrl, ...FALLBACK_ARBITRUM_RPCS]
      : FALLBACK_ARBITRUM_RPCS;

  let lastErr = null;
  for (const endpoint of candidates) {
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!res.ok) {
        lastErr = new Error(`Arbitrum RPC HTTP ${res.status} (${endpoint})`);
        continue;
      }
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(`Arbitrum RPC error ${data.error.code}: ${data.error.message}`);
        continue;
      }
      return data.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("All Arbitrum RPC endpoints failed");
}

/**
 * Verify that `txHash` succeeded on Arbitrum One and transferred >= `minAmountAtomic`
 * of Native USDC to `payTo`.
 */
export async function verifyDirectArbitrumTx({
  txHash,
  payTo,
  minAmountAtomic,
  rpcUrl = DEFAULT_ARBITRUM_RPC,
  usdcAddress = ARBITRUM_USDC_ADDRESS,
  replayStore = null,
  fetchImpl = fetch,
}) {
  const cleanHash = String(txHash || "").trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(cleanHash)) {
    return { valid: false, reason: "Invalid Arbitrum transaction hash format" };
  }

  if (replayStore && replayStore.has(cleanHash)) {
    return { valid: false, reason: "Transaction hash already redeemed (replay rejected)" };
  }

  const receipt = await jsonRpc(rpcUrl, "eth_getTransactionReceipt", [cleanHash], fetchImpl);
  if (!receipt) {
    return { valid: false, reason: "Transaction not found or still pending on Arbitrum One" };
  }
  if (receipt.status !== "0x1") {
    return { valid: false, reason: "Transaction reverted on-chain (status != 0x1)" };
  }

  const expectedToken = normalizeAddress(usdcAddress);
  const expectedToTopic = padTopicAddress(payTo);
  const minRequired = BigInt(minAmountAtomic);

  let matchedAmount = 0n;
  let payer = null;

  for (const log of receipt.logs || []) {
    if ((log.address || "").toLowerCase() !== expectedToken) continue;
    const topics = log.topics || [];
    if (topics.length < 3) continue;
    if (topics[0].toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
    if (topics[2].toLowerCase() !== expectedToTopic) continue;

    const val = BigInt(log.data || "0x0");
    matchedAmount += val;
    if (!payer) {
      payer = "0x" + topics[1].slice(-40).toLowerCase();
    }
  }

  if (matchedAmount < minRequired) {
    return {
      valid: false,
      reason: `Insufficient Arbitrum Native USDC transfer to ${payTo}: got ${matchedAmount}, need >= ${minRequired}`,
    };
  }

  if (replayStore) {
    replayStore.markUsed(cleanHash, {
      amount: matchedAmount.toString(),
      payer,
      blockNumber: receipt.blockNumber,
    });
  }

  return {
    valid: true,
    mode: "direct-arbitrum-tx",
    txHash: cleanHash,
    payer,
    amount: matchedAmount.toString(),
    blockNumber: receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null,
  };
}

/**
 * Verify & settle an x402 PAYMENT-SIGNATURE header via an external facilitator (e.g. Coinbase/custom x402 facilitator).
 */
export async function verifyViaFacilitator({
  paymentHeader,
  requirement,
  facilitatorUrl,
  fetchImpl = fetch,
}) {
  if (!facilitatorUrl) {
    return {
      valid: false,
      reason: "Server has no x402 facilitator configured; send X-Arbitrum-Tx-Hash instead",
    };
  }

  let decodedPayload;
  try {
    decodedPayload = JSON.parse(Buffer.from(paymentHeader, "base64").toString("utf8"));
  } catch {
    return { valid: false, reason: "Malformed base64 PAYMENT-SIGNATURE header" };
  }

  const base = facilitatorUrl.replace(/\/+$/, "");
  const verifyRes = await fetchImpl(`${base}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paymentPayload: decodedPayload, paymentRequirements: requirement }),
  });
  if (!verifyRes.ok) {
    return { valid: false, reason: `Facilitator /verify failed with HTTP ${verifyRes.status}` };
  }
  const verifyJson = await verifyRes.json();
  if (!verifyJson.isValid) {
    return { valid: false, reason: verifyJson.invalidReason || "Facilitator rejected payment" };
  }

  const settleRes = await fetchImpl(`${base}/settle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paymentPayload: decodedPayload, paymentRequirements: requirement }),
  });
  if (!settleRes.ok) {
    return { valid: false, reason: `Facilitator /settle failed with HTTP ${settleRes.status}` };
  }
  const settleJson = await settleRes.json();
  if (!settleJson.success) {
    return { valid: false, reason: settleJson.errorReason || "Facilitator settlement failed" };
  }

  return {
    valid: true,
    mode: "x402-facilitator",
    txHash: settleJson.transaction || null,
    payer: settleJson.payer || verifyJson.payer || null,
    amount: requirement.amount,
  };
}

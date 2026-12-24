/**
 * Real on-chain & web utility endpoints monetized by Arbitrum One Native USDC x402 paywall.
 * Zero external packages required — uses Arbitrum JSON-RPC + Node built-in fetch.
 */

import {
  ARBITRUM_USDC_ADDRESS,
  DEFAULT_ARBITRUM_RPC,
  atomicUsdcToString,
  normalizeAddress,
} from "./x402.js";
import { jsonRpc } from "./verifier.js";

// Minimal ERC-20 ABI function selectors
const SEL_BALANCE_OF = "0x70a08231";
const SEL_NAME = "0x06fdde03";
const SEL_SYMBOL = "0x95d89b41";
const SEL_DECIMALS = "0x313ce567";
const SEL_TOTAL_SUPPLY = "0x18160ddd";

function decodeAbiString(hex) {
  if (!hex || hex === "0x" || hex.length < 66) return null;
  const raw = hex.slice(2);
  try {
    // Dynamic string (offset + length + data)
    if (raw.length >= 128) {
      const offset = parseInt(raw.slice(0, 64), 16) * 2;
      if (offset < raw.length - 64) {
        const len = parseInt(raw.slice(offset, offset + 64), 16);
        const bytesHex = raw.slice(offset + 64, offset + 64 + len * 2);
        return Buffer.from(bytesHex, "hex").toString("utf8").replace(/\0+$/, "");
      }
    }
    // Fallback: bytes32 string
    return Buffer.from(raw.slice(0, 64), "hex").toString("utf8").replace(/\0+$/, "");
  } catch {
    return null;
  }
}

async function safeEthCall(rpcUrl, to, data, fetchImpl) {
  try {
    return await jsonRpc(rpcUrl, "eth_call", [{ to, data }, "latest"], fetchImpl);
  } catch {
    return null;
  }
}

/**
 * Paid Endpoint #1 ($0.05 USDC): Live Arbitrum One Wallet / Contract Risk & Balance Inspector.
 * Queries ETH balance, Native USDC balance, bytecode presence (EOA vs Contract),
 * EIP-1967 proxy implementation slot, nonce, and ERC-20 metadata if contract.
 */
export async function inspectArbitrumAddress(address, rpcUrl = DEFAULT_ARBITRUM_RPC, fetchImpl = fetch) {
  const addr = normalizeAddress(address);
  const paddedAddr = "0".repeat(24) + addr.slice(2);
  // EIP-1967 implementation storage slot: bytes32(uint256(keccak256('eip1967.proxy.implementation')) - 1)
  const EIP1967_IMPL_SLOT =
    "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

  const [ethBalanceHex, nonceHex, codeHex, usdcBalHex, implSlotHex, blockHex] = await Promise.all([
    jsonRpc(rpcUrl, "eth_getBalance", [addr, "latest"], fetchImpl),
    jsonRpc(rpcUrl, "eth_getTransactionCount", [addr, "latest"], fetchImpl),
    jsonRpc(rpcUrl, "eth_getCode", [addr, "latest"], fetchImpl),
    safeEthCall(rpcUrl, ARBITRUM_USDC_ADDRESS, SEL_BALANCE_OF + paddedAddr, fetchImpl),
    jsonRpc(rpcUrl, "eth_getStorageAt", [addr, EIP1967_IMPL_SLOT, "latest"], fetchImpl),
    jsonRpc(rpcUrl, "eth_blockNumber", [], fetchImpl),
  ]);

  const isContract = Boolean(codeHex && codeHex !== "0x" && codeHex.length > 2);
  const ethWei = BigInt(ethBalanceHex || "0x0");
  const ethFormatted = (Number(ethWei) / 1e18).toFixed(6);
  const usdcAtomic = usdcBalHex && usdcBalHex !== "0x" ? BigInt(usdcBalHex) : 0n;

  let proxyImplementation = null;
  if (implSlotHex && /^0x[0-9a-fA-F]{64}$/.test(implSlotHex)) {
    const candidate = "0x" + implSlotHex.slice(-40).toLowerCase();
    if (candidate !== "0x0000000000000000000000000000000000000000") {
      proxyImplementation = candidate;
    }
  }

  let erc20 = null;
  if (isContract) {
    const [nameHex, symbolHex, decimalsHex, supplyHex] = await Promise.all([
      safeEthCall(rpcUrl, addr, SEL_NAME, fetchImpl),
      safeEthCall(rpcUrl, addr, SEL_SYMBOL, fetchImpl),
      safeEthCall(rpcUrl, addr, SEL_DECIMALS, fetchImpl),
      safeEthCall(rpcUrl, addr, SEL_TOTAL_SUPPLY, fetchImpl),
    ]);
    const symbol = decodeAbiString(symbolHex);
    const name = decodeAbiString(nameHex);
    if (symbol || name) {
      erc20 = {
        name,
        symbol,
        decimals: decimalsHex && decimalsHex !== "0x" ? Number(BigInt(decimalsHex)) : null,
        totalSupplyRaw: supplyHex && supplyHex !== "0x" ? BigInt(supplyHex).toString() : null,
      };
    }
  }

  const riskSignals = [];
  if (isContract && proxyImplementation) {
    riskSignals.push("Upgradeable EIP-1967 proxy contract (implementation can change)");
  }
  if (!isContract && parseInt(nonceHex, 16) === 0 && ethWei === 0n && usdcAtomic === 0n) {
    riskSignals.push("Fresh/unused EOA with zero nonce and zero ETH/USDC balance");
  }
  if (isContract && (codeHex.length - 2) / 2 < 100) {
    riskSignals.push("Minimal bytecode contract (possible minimal clone/forwarder)");
  }

  return {
    network: "eip155:42161",
    blockNumber: parseInt(blockHex, 16),
    address: addr,
    accountType: isContract ? "CONTRACT" : "EOA",
    bytecodeBytes: isContract ? (codeHex.length - 2) / 2 : 0,
    nonce: parseInt(nonceHex, 16),
    balances: {
      eth: ethFormatted,
      ethWei: ethWei.toString(),
      usdc: atomicUsdcToString(usdcAtomic),
      usdcAtomic: usdcAtomic.toString(),
    },
    eip1967ProxyImplementation: proxyImplementation,
    erc20Metadata: erc20,
    riskSignals,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Paid Endpoint #2 ($0.02 USDC): Clean URL-to-Structured-Metadata & Markdown-Ready Text Extractor
 * for AI agents (strips scripts/styles, extracts title, meta description, headings, links, word count).
 * Rejects private/loopback hosts to prevent SSRF.
 */
export async function extractWebPage(targetUrl, fetchImpl = fetch) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error("Invalid URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http/https URLs are allowed");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    host === "::1"
  ) {
    throw new Error("Private or loopback addresses are blocked");
  }

  const res = await fetchImpl(parsed.toString(), {
    headers: { "User-Agent": "arb-x402-devkit/0.1 (+https://github.com)" },
    redirect: "follow",
  });
  const html = (await res.text()).slice(0, 500_000);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
  );
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 25);

  const cleanedText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();

  return {
    url: parsed.toString(),
    httpStatus: res.status,
    title: titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null,
    description: descMatch ? descMatch[1].trim() : null,
    headings,
    wordCount: cleanedText ? cleanedText.split(" ").length : 0,
    excerpt: cleanedText.slice(0, 4000),
    extractedAt: new Date().toISOString(),
  };
}

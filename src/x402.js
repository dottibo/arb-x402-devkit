/**
 * Arbitrum One Native USDC constants & x402 payment requirement builders.
 * Zero external dependencies — works in Node 20+ and Cloudflare Workers.
 */

export const ARBITRUM_NETWORK = "eip155:42161";
export const ARBITRUM_CHAIN_ID = 42161;
export const ARBITRUM_USDC_ADDRESS = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
export const ARBITRUM_USDC_DECIMALS = 6;
export const DEFAULT_ARBITRUM_RPC = "https://arb1.arbitrum.io/rpc";
export const FALLBACK_ARBITRUM_RPCS = [
  "https://arbitrum-one-rpc.publicnode.com",
  "https://1rpc.io/arb",
  "https://arb-pokt.nodies.app",
  "https://arb1.arbitrum.io/rpc",
];
export const DEFAULT_PAY_TO = "0x9e8209e952E5c3Fe6d8b4366dbE3AF5Cb647fA89";

// keccak256("Transfer(address,address,uint256)")
export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/**
 * Convert a human USD/USDC price string (e.g. "$0.05", "0.25", 1.5) to USDC atomic units (6 decimals).
 */
export function usdToAtomicUsdc(price) {
  const cleaned = String(price).trim().replace(/^\$/, "").replace(/\s*USDC$/i, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error(`Invalid USD price: ${price}`);
  }
  const [whole, frac = ""] = cleaned.split(".");
  if (frac.length > ARBITRUM_USDC_DECIMALS) {
    throw new Error(`USDC supports at most ${ARBITRUM_USDC_DECIMALS} decimal places: ${price}`);
  }
  const padded = frac.padEnd(ARBITRUM_USDC_DECIMALS, "0");
  return (BigInt(whole) * 1_000_000n + BigInt(padded)).toString();
}

export function atomicUsdcToString(atomic) {
  const n = BigInt(atomic);
  const whole = n / 1_000_000n;
  const frac = (n % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export function normalizeAddress(addr) {
  const s = String(addr || "").trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) {
    throw new Error(`Invalid EVM address: ${addr}`);
  }
  return s.toLowerCase();
}

export function padTopicAddress(addr) {
  return "0x" + "0".repeat(24) + normalizeAddress(addr).slice(2);
}

/**
 * Build an x402 v2 PaymentRequired response payload + base64 PAYMENT-REQUIRED header.
 */
export function buildPaymentRequired({
  resourceUrl,
  description,
  priceUsd,
  payTo = DEFAULT_PAY_TO,
  maxTimeoutSeconds = 300,
  facilitatorUrl = null,
}) {
  const amount = usdToAtomicUsdc(priceUsd);
  const payToNormalized = normalizeAddress(payTo);

  const requirement = {
    scheme: "exact",
    network: ARBITRUM_NETWORK,
    amount,
    asset: ARBITRUM_USDC_ADDRESS,
    payTo: payToNormalized,
    maxTimeoutSeconds,
    extra: {
      name: "USD Coin",
      version: "2",
      decimals: ARBITRUM_USDC_DECIMALS,
      symbol: "USDC",
      directTxHeader: "X-Arbitrum-Tx-Hash",
      ...(facilitatorUrl ? { facilitatorUrl } : {}),
    },
  };

  const payload = {
    x402Version: 2,
    error: "Payment Required — pay in Native USDC on Arbitrum One (eip155:42161)",
    resource: {
      url: resourceUrl,
      description,
      mimeType: "application/json",
    },
    accepts: [requirement],
  };

  const headerValue = Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
  return { payload, headerValue, requirement };
}

# arb-x402-devkit

Zero-dependency **Arbitrum One Native USDC (`eip155:42161`) x402** HTTP 402 paywall middleware, direct on-chain ERC-20 receipt verifier, and ready-to-deploy Cloudflare Workers / Node.js paid API server.

**Live Production Demo:** https://arb-x402-devkit.arb-x402-devkit.workers.dev  
**Free Live Arbitrum USDC Inspection:** https://arb-x402-devkit.arb-x402-devkit.workers.dev/free/inspect-usdc

## Why this exists

Most x402 tutorials default to Base or require heavyweight SDKs and third-party facilitators. `arb-x402-devkit` gives any Node 20+ or Cloudflare Workers API **instant Arbitrum One Native USDC (`0xaf88d065e77c8cC2239327C5EDb3A432268e5831`) monetization** with:

- **Zero npm dependencies** (pure ESM + native `fetch`).
- **Dual verification**:
  1. **Direct Arbitrum One on-chain tx receipt verification** (`X-Arbitrum-Tx-Hash`) — verifies `status == 0x1` and ERC-20 `Transfer(from, payTo, amount)` directly against Arbitrum JSON-RPC with replay protection. Zero facilitator fees.
  2. **Standard x402 v2 Facilitator mode** (`PAYMENT-SIGNATURE` / `X-PAYMENT` + `PAYMENT-REQUIRED` / `PAYMENT-RESPONSE` headers) when `X402_FACILITATOR_URL` is configured.
- **Built-in monetized endpoints ready out of the box**:
  - `GET /v1/arbitrum/inspect?address=0x...` (`$0.05 USDC`) — Live ETH & Native USDC balance, EOA vs Contract bytecode size, EIP-1967 proxy slot check, ERC-20 metadata, and risk signals.
  - `GET /v1/web/extract?url=https://...` (`$0.02 USDC`) — SSRF-safe structured metadata, headings, and clean text extraction for AI agents.
  - `GET /free/inspect-usdc` (`$0.00`) — Live free demo inspecting the Arbitrum Native USDC contract.

## Quickstart (Local Node.js)

```bash
# Run tests (4/4 passing)
npm test

# Start paid API server on :4020
PAY_TO=0x9e8209e952E5c3Fe6d8b4366dbE3AF5Cb647fA89 npm start

# Free demo endpoint
curl http://localhost:4020/free/inspect-usdc

# Paid endpoint (returns HTTP 402 + PAYMENT-REQUIRED x402 v2 header)
curl -i "http://localhost:4020/v1/arbitrum/inspect?address=0xaf88d065e77c8cC2239327C5EDb3A432268e5831"
```

## Deploy for $0/month (Cloudflare Workers)

```bash
npx wrangler deploy
```

Bind a KV namespace named `REPLAY_KV` in `wrangler.toml` for global cross-isolate transaction replay protection.

## Embed in Your Own API

```js
import { enforceArbitrumX402, ReplayStore } from "./src/index.js";

const replayStore = new ReplayStore("./replay-cache.json");

const gate = await enforceArbitrumX402({
  req,
  resourceUrl: "https://your-api.example/v1/report",
  description: "Custom AI/Web3 report",
  priceUsd: "$0.10",
  payTo: "0xYourArbitrumWallet",
  replayStore,
});

if (!gate.ok) {
  res.writeHead(gate.status, gate.headers);
  return res.end(JSON.stringify(gate.body));
}
// Payment verified on Arbitrum One — fulfill request and attach gate.responseHeaders
```

## Custom Integration & Support (Paid Services)

Need custom x402 Arbitrum USDC paywalls, MCP server monetization, or on-chain payment automation integrated into your API or SaaS?

- **Quick x402 Paywall Integration (1–3 endpoints + Cloudflare deploy)**: `$45 USDC`
- **Custom MCP Server + Arbitrum USDC Per-Call Billing**: `$120 USDC`
- **Tips / Sponsorships (Arbitrum One Native USDC)**: `0x9e8209e952E5c3Fe6d8b4366dbE3AF5Cb647fA89`

## License

MIT

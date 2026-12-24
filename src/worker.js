/**
 * Cloudflare Worker entrypoint for zero-cost ($0/mo, 100k req/day) deployment of arb-x402-devkit.
 * Deploy with: `npx wrangler deploy`
 * Note: For cross-isolate replay protection in production, bind a Cloudflare KV namespace named `REPLAY_KV`.
 */

import {
  ARBITRUM_NETWORK,
  ARBITRUM_USDC_ADDRESS,
  DEFAULT_ARBITRUM_RPC,
  DEFAULT_PAY_TO,
  buildPaymentRequired,
} from "./x402.js";
import { verifyDirectArbitrumTx, verifyViaFacilitator } from "./verifier.js";
import { extractWebPage, inspectArbitrumAddress } from "./tools.js";
import { renderLandingHtml } from "./landing.js";

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, X-Arbitrum-Tx-Hash",
      ...extraHeaders,
    },
  });
}

async function gateWorkerRequest(request, env, priceUsd, description) {
  const payTo = env.PAY_TO || DEFAULT_PAY_TO;
  const rpcUrl = env.ARBITRUM_RPC_URL || DEFAULT_ARBITRUM_RPC;
  const facilitatorUrl = env.X402_FACILITATOR_URL || null;

  const { payload, headerValue, requirement } = buildPaymentRequired({
    resourceUrl: request.url,
    description,
    priceUsd,
    payTo,
    facilitatorUrl,
  });

  const directTx = request.headers.get("x-arbitrum-tx-hash");
  const x402Sig = request.headers.get("payment-signature") || request.headers.get("x-payment");

  if (!directTx && !x402Sig) {
    return {
      ok: false,
      response: jsonResp(payload, 402, {
        "PAYMENT-REQUIRED": headerValue,
        "X-Accept-Network": ARBITRUM_NETWORK,
        "X-Accept-Asset": ARBITRUM_USDC_ADDRESS,
      }),
    };
  }

  let verdict;
  if (directTx) {
    const clean = directTx.trim().toLowerCase();
    if (env.REPLAY_KV) {
      const seen = await env.REPLAY_KV.get(`tx:${clean}`);
      if (seen) {
        return {
          ok: false,
          response: jsonResp(
            { ...payload, verificationError: "Transaction hash already redeemed (replay rejected)" },
            402,
            { "PAYMENT-REQUIRED": headerValue }
          ),
        };
      }
    }
    verdict = await verifyDirectArbitrumTx({
      txHash: clean,
      payTo: requirement.payTo,
      minAmountAtomic: requirement.amount,
      rpcUrl,
    });
    if (verdict.valid && env.REPLAY_KV) {
      await env.REPLAY_KV.put(`tx:${clean}`, JSON.stringify(verdict), {
        expirationTtl: 60 * 60 * 24 * 30,
      });
    }
  } else {
    verdict = await verifyViaFacilitator({
      paymentHeader: x402Sig,
      requirement,
      facilitatorUrl,
    });
  }

  if (!verdict.valid) {
    return {
      ok: false,
      response: jsonResp({ ...payload, verificationError: verdict.reason }, 402, {
        "PAYMENT-REQUIRED": headerValue,
      }),
    };
  }

  const receiptHeader = btoa(
    JSON.stringify({
      success: true,
      network: ARBITRUM_NETWORK,
      asset: ARBITRUM_USDC_ADDRESS,
      payTo: requirement.payTo,
      ...verdict,
    })
  );
  return { ok: true, verdict, receiptHeader };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, X-Arbitrum-Tx-Hash",
        },
      });
    }

    const url = new URL(request.url);
    const rpcUrl = env.ARBITRUM_RPC_URL || DEFAULT_ARBITRUM_RPC;
    const payTo = env.PAY_TO || DEFAULT_PAY_TO;

    try {
      const accept = request.headers.get("accept") || "";
      if (url.pathname === "/docs" || (url.pathname === "/" && accept.includes("text/html"))) {
        return new Response(renderLandingHtml({ payTo, baseUrl: url.origin }), {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      if (url.pathname === "/.well-known/x402" || url.pathname === "/.well-known/x402.json") {
        return jsonResp({
          version: 2,
          name: "arb-x402-devkit",
          description:
            "Arbitrum One Native USDC (eip155:42161) x402 API — live Arbitrum address/contract/EIP-1967 proxy risk inspector ($0.05) and SSRF-safe web text extractor ($0.02).",
          homepage: url.origin,
          repository: "https://github.com/dottibo/arb-x402-devkit",
          network: ARBITRUM_NETWORK,
          asset: ARBITRUM_USDC_ADDRESS,
          payTo,
          resources: [
            {
              url: `${url.origin}/v1/arbitrum/inspect?address=0xaf88d065e77c8cC2239327C5EDb3A432268e5831`,
              method: "GET",
              priceUsd: "$0.05",
              description: "Live Arbitrum One address/contract/ERC-20 & EIP-1967 proxy inspector",
            },
            {
              url: `${url.origin}/v1/web/extract?url=https://example.com`,
              method: "GET",
              priceUsd: "$0.02",
              description: "SSRF-safe structured web metadata & text extractor for AI agents",
            },
          ],
        });
      }

      if (url.pathname === "/llms.txt") {
        const txt = [
          "# arb-x402-devkit",
          "",
          "> Zero-dependency Arbitrum One Native USDC (eip155:42161) x402 pay-per-call API and middleware.",
          "",
          `Base URL: ${url.origin}`,
          `Payment Network: ${ARBITRUM_NETWORK}`,
          `Payment Asset: ${ARBITRUM_USDC_ADDRESS} (Native USDC, 6 decimals)`,
          `PayTo: ${payTo}`,
          "",
          "## Free Endpoints",
          `- GET ${url.origin}/health — JSON catalog`,
          `- GET ${url.origin}/free/inspect-usdc — Live Arbitrum Mainnet USDC contract inspection demo`,
          `- GET ${url.origin}/.well-known/x402 — Machine-readable x402 discovery manifest`,
          "",
          "## Paid Endpoints (HTTP 402 / x402 v2)",
          `- GET ${url.origin}/v1/arbitrum/inspect?address=0x... — $0.05 USDC (Arbitrum ETH/USDC balances, bytecode, EIP-1967 proxy, ERC-20 metadata, risk signals)`,
          `- GET ${url.origin}/v1/web/extract?url=https://... — $0.02 USDC (SSRF-safe title, description, headings, word count, clean text excerpt)`,
          "",
          "## Payment Headers",
          "- Direct On-Chain (0% fee): send Native USDC on Arbitrum One to PayTo, retry with `X-Arbitrum-Tx-Hash: 0x...`",
          "- x402 Facilitator: send standard `PAYMENT-SIGNATURE` header",
          "",
          "## Source",
          "- https://github.com/dottibo/arb-x402-devkit",
        ].join("\n");
        return new Response(txt, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }

      if (url.pathname === "/" || url.pathname === "/health") {
        return jsonResp({
          service: "arb-x402-devkit",
          status: "ok",
          runtime: "cloudflare-workers",
          version: "0.1.0",
          paymentNetwork: ARBITRUM_NETWORK,
          paymentAsset: ARBITRUM_USDC_ADDRESS,
          payTo,
          discovery: {
            x402: `${url.origin}/.well-known/x402`,
            llms: `${url.origin}/llms.txt`,
          },
          endpoints: [
            { path: "/v1/arbitrum/inspect?address=0x...", priceUsd: "$0.05" },
            { path: "/v1/web/extract?url=https://...", priceUsd: "$0.02" },
            { path: "/free/inspect-usdc", priceUsd: "$0.00" },
          ],
        });
      }

      if (url.pathname === "/free/inspect-usdc") {
        return jsonResp({ demo: true, ...(await inspectArbitrumAddress(ARBITRUM_USDC_ADDRESS, rpcUrl)) });
      }

      if (url.pathname === "/v1/arbitrum/inspect") {
        const address = url.searchParams.get("address");
        if (!address) return jsonResp({ error: "Missing ?address=0x..." }, 400);
        const gate = await gateWorkerRequest(
          request,
          env,
          "$0.05",
          "Live Arbitrum One address, USDC balance, ERC-20 & EIP-1967 proxy inspection"
        );
        if (!gate.ok) return gate.response;
        const data = await inspectArbitrumAddress(address, rpcUrl);
        return jsonResp({ payment: gate.verdict, data }, 200, { "PAYMENT-RESPONSE": gate.receiptHeader });
      }

      if (url.pathname === "/v1/web/extract") {
        const target = url.searchParams.get("url");
        if (!target) return jsonResp({ error: "Missing ?url=https://..." }, 400);
        const gate = await gateWorkerRequest(
          request,
          env,
          "$0.02",
          "Structured web page metadata, headings, and clean text extraction"
        );
        if (!gate.ok) return gate.response;
        const data = await extractWebPage(target);
        return jsonResp({ payment: gate.verdict, data }, 200, { "PAYMENT-RESPONSE": gate.receiptHeader });
      }

      return jsonResp({ error: "Not Found" }, 404);
    } catch (err) {
      return jsonResp({ error: err.message || "Internal Server Error" }, 500);
    }
  },
};

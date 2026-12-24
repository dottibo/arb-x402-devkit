/**
 * Express / Node HTTP x402 Arbitrum One Native USDC Paywall Middleware + Ready-to-Run API Server.
 */

import http from "node:http";
import { URL } from "node:url";
import {
  ARBITRUM_NETWORK,
  ARBITRUM_USDC_ADDRESS,
  DEFAULT_ARBITRUM_RPC,
  DEFAULT_PAY_TO,
  buildPaymentRequired,
} from "./x402.js";
import { ReplayStore, verifyDirectArbitrumTx, verifyViaFacilitator } from "./verifier.js";
import { extractWebPage, inspectArbitrumAddress } from "./tools.js";
import { renderLandingHtml } from "./landing.js";

/**
 * Reusable paywall guard for any Node.js or Fetch-style API handler.
 */
export async function enforceArbitrumX402({
  req,
  resourceUrl,
  description,
  priceUsd,
  payTo = DEFAULT_PAY_TO,
  rpcUrl = DEFAULT_ARBITRUM_RPC,
  facilitatorUrl = null,
  replayStore = null,
  fetchImpl = fetch,
}) {
  const { payload, headerValue, requirement } = buildPaymentRequired({
    resourceUrl,
    description,
    priceUsd,
    payTo,
    facilitatorUrl,
  });

  const headers = req.headers || {};
  const directTx = headers["x-arbitrum-tx-hash"];
  const x402Sig = headers["payment-signature"] || headers["x-payment"];

  if (!directTx && !x402Sig) {
    return {
      ok: false,
      status: 402,
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-REQUIRED": headerValue,
        "X-Accept-Network": ARBITRUM_NETWORK,
        "X-Accept-Asset": ARBITRUM_USDC_ADDRESS,
      },
      body: payload,
    };
  }

  let verdict;
  if (directTx) {
    verdict = await verifyDirectArbitrumTx({
      txHash: directTx,
      payTo: requirement.payTo,
      minAmountAtomic: requirement.amount,
      rpcUrl,
      replayStore,
      fetchImpl,
    });
  } else {
    verdict = await verifyViaFacilitator({
      paymentHeader: x402Sig,
      requirement,
      facilitatorUrl,
      fetchImpl,
    });
  }

  if (!verdict.valid) {
    return {
      ok: false,
      status: 402,
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-REQUIRED": headerValue,
      },
      body: {
        ...payload,
        verificationError: verdict.reason,
      },
    };
  }

  const responseReceipt = Buffer.from(
    JSON.stringify({
      success: true,
      network: ARBITRUM_NETWORK,
      asset: ARBITRUM_USDC_ADDRESS,
      payTo: requirement.payTo,
      ...verdict,
    }),
    "utf8"
  ).toString("base64");

  return {
    ok: true,
    receipt: verdict,
    responseHeaders: {
      "PAYMENT-RESPONSE": responseReceipt,
    },
  };
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, X-Arbitrum-Tx-Hash",
    ...extraHeaders,
  });
  res.end(body);
}

export function createServer(options = {}) {
  const payTo = options.payTo || process.env.PAY_TO || DEFAULT_PAY_TO;
  const rpcUrl = options.rpcUrl || process.env.ARBITRUM_RPC_URL || DEFAULT_ARBITRUM_RPC;
  const facilitatorUrl = options.facilitatorUrl || process.env.X402_FACILITATOR_URL || null;
  const replayStore = options.replayStore || new ReplayStore(options.replayFile || null);
  const fetchImpl = options.fetchImpl || fetch;

  return http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, X-Arbitrum-Tx-Hash",
      });
      res.end();
      return;
    }

    const host = req.headers.host || "localhost:4020";
    const fullUrl = new URL(req.url || "/", `http://${host}`);
    const pathname = fullUrl.pathname;

    try {
      // Interactive HTML landing page for browsers at / or /docs
      const accept = String(req.headers.accept || "");
      if (pathname === "/docs" || (pathname === "/" && accept.includes("text/html"))) {
        const html = renderLandingHtml({ payTo, baseUrl: fullUrl.origin });
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }

      // Free discovery & health endpoints (JSON)
      if (pathname === "/" || pathname === "/health") {
        return sendJson(res, 200, {
          service: "arb-x402-devkit",
          version: "0.1.0",
          status: "ok",
          paymentNetwork: ARBITRUM_NETWORK,
          paymentAsset: ARBITRUM_USDC_ADDRESS,
          payTo,
          endpoints: [
            {
              path: "/v1/arbitrum/inspect?address=0x...",
              priceUsd: "$0.05",
              description: "Live Arbitrum One address/contract/ERC-20 & EIP-1967 proxy risk inspector",
            },
            {
              path: "/v1/web/extract?url=https://...",
              priceUsd: "$0.02",
              description: "Clean structured metadata & text extractor for AI agents",
            },
            {
              path: "/free/inspect-usdc",
              priceUsd: "$0.00",
              description: "Free live demo inspecting the Arbitrum Native USDC contract",
            },
          ],
        });
      }

      if (pathname === "/free/inspect-usdc") {
        const result = await inspectArbitrumAddress(ARBITRUM_USDC_ADDRESS, rpcUrl, fetchImpl);
        return sendJson(res, 200, { demo: true, ...result });
      }

      // Paid Endpoint 1: Arbitrum Address & Contract Inspector ($0.05 USDC)
      if (pathname === "/v1/arbitrum/inspect") {
        const address = fullUrl.searchParams.get("address");
        if (!address) {
          return sendJson(res, 400, { error: "Missing required query parameter: ?address=0x..." });
        }
        const gate = await enforceArbitrumX402({
          req,
          resourceUrl: fullUrl.toString(),
          description: "Live Arbitrum One address, USDC balance, ERC-20 & EIP-1967 proxy inspection",
          priceUsd: "$0.05",
          payTo,
          rpcUrl,
          facilitatorUrl,
          replayStore,
          fetchImpl,
        });
        if (!gate.ok) {
          return sendJson(res, gate.status, gate.body, gate.headers);
        }
        const report = await inspectArbitrumAddress(address, rpcUrl, fetchImpl);
        return sendJson(res, 200, { payment: gate.receipt, data: report }, gate.responseHeaders);
      }

      // Paid Endpoint 2: Web Page Structured Extractor ($0.02 USDC)
      if (pathname === "/v1/web/extract") {
        const target = fullUrl.searchParams.get("url");
        if (!target) {
          return sendJson(res, 400, { error: "Missing required query parameter: ?url=https://..." });
        }
        const gate = await enforceArbitrumX402({
          req,
          resourceUrl: fullUrl.toString(),
          description: "Structured web page metadata, headings, and clean text extraction",
          priceUsd: "$0.02",
          payTo,
          rpcUrl,
          facilitatorUrl,
          replayStore,
          fetchImpl,
        });
        if (!gate.ok) {
          return sendJson(res, gate.status, gate.body, gate.headers);
        }
        const extracted = await extractWebPage(target, fetchImpl);
        return sendJson(res, 200, { payment: gate.receipt, data: extracted }, gate.responseHeaders);
      }

      return sendJson(res, 404, { error: "Not Found", hint: "GET / for endpoint catalog" });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || "Internal Server Error" });
    }
  });
}

// Allow running directly: `node src/server.js`
if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  const port = Number(process.env.PORT || 4020);
  const server = createServer();
  server.listen(port, () => {
    console.log(`arb-x402-devkit listening on http://localhost:${port}`);
    console.log(`Receiving Native USDC on Arbitrum One (${ARBITRUM_NETWORK}) -> ${process.env.PAY_TO || DEFAULT_PAY_TO}`);
  });
}

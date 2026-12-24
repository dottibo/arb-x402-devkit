import test from "node:test";
import assert from "node:assert/strict";
import {
  ARBITRUM_NETWORK,
  ARBITRUM_USDC_ADDRESS,
  DEFAULT_PAY_TO,
  ERC20_TRANSFER_TOPIC,
  ReplayStore,
  atomicUsdcToString,
  buildPaymentRequired,
  createServer,
  padTopicAddress,
  usdToAtomicUsdc,
  verifyDirectArbitrumTx,
} from "../src/index.js";

test("usdToAtomicUsdc & atomicUsdcToString precision", () => {
  assert.equal(usdToAtomicUsdc("$0.05"), "50000");
  assert.equal(usdToAtomicUsdc("1.234567"), "1234567");
  assert.equal(usdToAtomicUsdc("10 USDC"), "10000000");
  assert.equal(atomicUsdcToString("50000"), "0.05");
  assert.equal(atomicUsdcToString("100000000"), "100");
  assert.throws(() => usdToAtomicUsdc("0.1234567"));
  assert.throws(() => usdToAtomicUsdc("-1"));
});

test("buildPaymentRequired produces valid x402 v2 Arbitrum USDC requirement", () => {
  const { payload, headerValue } = buildPaymentRequired({
    resourceUrl: "https://api.example.com/v1/arbitrum/inspect?address=0x123",
    description: "Inspect address",
    priceUsd: "$0.05",
  });
  assert.equal(payload.x402Version, 2);
  assert.equal(payload.accepts[0].network, ARBITRUM_NETWORK);
  assert.equal(payload.accepts[0].asset, ARBITRUM_USDC_ADDRESS);
  assert.equal(payload.accepts[0].amount, "50000");
  assert.equal(payload.accepts[0].payTo, DEFAULT_PAY_TO.toLowerCase());
  const decoded = JSON.parse(Buffer.from(headerValue, "base64").toString("utf8"));
  assert.deepEqual(decoded, payload);
});

test("verifyDirectArbitrumTx validates Transfer log & rejects replays and underpayments", async () => {
  const payTo = DEFAULT_PAY_TO.toLowerCase();
  const payer = "0x1111111111111111111111111111111111111111";
  const txHash = "0x" + "a".repeat(64);
  const store = new ReplayStore();

  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      jsonrpc: "2.0",
      id: 1,
      result: {
        status: "0x1",
        blockNumber: "0x1ff51200",
        logs: [
          {
            address: ARBITRUM_USDC_ADDRESS,
            topics: [ERC20_TRANSFER_TOPIC, padTopicAddress(payer), padTopicAddress(payTo)],
            data: "0x" + (50_000n).toString(16).padStart(64, "0"),
          },
        ],
      },
    }),
  });

  // Underpayment rejected (requires 100_000, tx only sent 50_000)
  const under = await verifyDirectArbitrumTx({
    txHash,
    payTo,
    minAmountAtomic: "100000",
    replayStore: store,
    fetchImpl: mockFetch,
  });
  assert.equal(under.valid, false);
  assert.match(under.reason, /Insufficient/);

  // Exact amount accepted
  const ok = await verifyDirectArbitrumTx({
    txHash,
    payTo,
    minAmountAtomic: "50000",
    replayStore: store,
    fetchImpl: mockFetch,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.payer, payer);
  assert.equal(ok.amount, "50000");

  // Replay rejected
  const replay = await verifyDirectArbitrumTx({
    txHash,
    payTo,
    minAmountAtomic: "50000",
    replayStore: store,
    fetchImpl: mockFetch,
  });
  assert.equal(replay.valid, false);
  assert.match(replay.reason, /replay/i);
});

test("HTTP server returns 402 with PAYMENT-REQUIRED header when unpaid, 200 when paid", async () => {
  const payTo = DEFAULT_PAY_TO.toLowerCase();
  const payer = "0x2222222222222222222222222222222222222222";
  const txHash = "0x" + "b".repeat(64);

  const mockFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    const method = body.method;
    let result = "0x0";
    if (method === "eth_getTransactionReceipt") {
      result = {
        status: "0x1",
        blockNumber: "0x1ff51201",
        logs: [
          {
            address: ARBITRUM_USDC_ADDRESS,
            topics: [ERC20_TRANSFER_TOPIC, padTopicAddress(payer), padTopicAddress(payTo)],
            data: "0x" + (50_000n).toString(16).padStart(64, "0"),
          },
        ],
      };
    } else if (method === "eth_getBalance") {
      result = "0xde0b6b3a7640000"; // 1 ETH
    } else if (method === "eth_getTransactionCount") {
      result = "0x5";
    } else if (method === "eth_getCode") {
      result = "0x";
    } else if (method === "eth_call") {
      result = "0x" + (100_000_000n).toString(16).padStart(64, "0"); // 100 USDC
    } else if (method === "eth_getStorageAt") {
      result = "0x" + "0".repeat(64);
    } else if (method === "eth_blockNumber") {
      result = "0x1ff51201";
    }
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };

  const server = createServer({ fetchImpl: mockFetch });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unpaid -> HTTP 402 + PAYMENT-REQUIRED header
    const unpaid = await fetch(`${baseUrl}/v1/arbitrum/inspect?address=${payTo}`);
    assert.equal(unpaid.status, 402);
    assert.ok(unpaid.headers.get("payment-required"));
    const unpaidBody = await unpaid.json();
    assert.equal(unpaidBody.accepts[0].amount, "50000");

    // 2. Paid with valid tx hash -> HTTP 200 + PAYMENT-RESPONSE header
    const paid = await fetch(`${baseUrl}/v1/arbitrum/inspect?address=${payTo}`, {
      headers: { "X-Arbitrum-Tx-Hash": txHash },
    });
    assert.equal(paid.status, 200);
    assert.ok(paid.headers.get("payment-response"));
    const paidBody = await paid.json();
    assert.equal(paidBody.payment.valid, true);
    assert.equal(paidBody.data.balances.usdc, "100");
    assert.equal(paidBody.data.accountType, "EOA");

    // 3. Reusing same tx hash -> rejected with 402
    const reused = await fetch(`${baseUrl}/v1/arbitrum/inspect?address=${payTo}`, {
      headers: { "X-Arbitrum-Tx-Hash": txHash },
    });
    assert.equal(reused.status, 402);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

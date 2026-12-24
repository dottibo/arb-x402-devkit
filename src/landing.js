/**
 * Landing page HTML (served at GET / when Accept includes text/html or GET /docs)
 * Clean, zero-dependency developer landing page with live interactive demo + USDC payment & hiring CTA.
 */

import { ARBITRUM_NETWORK, ARBITRUM_USDC_ADDRESS } from "./x402.js";

export function renderLandingHtml({ payTo, baseUrl = "" }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>arb-x402-devkit — Arbitrum Native USDC x402 API &amp; Paywall</title>
<style>
  :root { --bg:#0b1020; --card:#131b31; --fg:#e8eefc; --muted:#9fb0d6; --accent:#3b82f6; --green:#22c55e; --border:#253255; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); line-height:1.6; }
  .wrap { max-width:920px; margin:0 auto; padding:36px 20px 64px; }
  .badge { display:inline-block; background:#1b2848; border:1px solid var(--border); color:#93c5fd; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:600; letter-spacing:.03em; }
  h1 { font-size:34px; margin:14px 0 8px; line-height:1.2; }
  h2 { font-size:20px; margin:32px 0 12px; border-bottom:1px solid var(--border); padding-bottom:6px; }
  p.lead { color:var(--muted); font-size:16px; margin-top:0; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:16px; margin:20px 0; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:18px; }
  .price { color:var(--green); font-weight:700; font-size:18px; }
  code, pre { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; }
  pre { background:#070b15; border:1px solid var(--border); padding:14px; border-radius:10px; overflow-x:auto; font-size:13px; color:#cfe0ff; }
  a { color:#60a5fa; text-decoration:none; }
  a:hover { text-decoration:underline; }
  .btn { display:inline-block; background:var(--accent); color:#fff; padding:9px 15px; border-radius:8px; font-weight:600; font-size:14px; border:none; cursor:pointer; }
  .btn.sec { background:#1e293b; border:1px solid var(--border); }
  #demoOut { margin-top:12px; max-height:300px; overflow:auto; display:none; }
  .addr { word-break:break-all; font-size:13px; background:#070b15; padding:8px 10px; border-radius:8px; border:1px solid var(--border); }
</style>
</head>
<body>
<div class="wrap">
  <span class="badge">x402 v2 &bull; Arbitrum One Native USDC (${ARBITRUM_NETWORK})</span>
  <h1>arb-x402-devkit</h1>
  <p class="lead">Zero-dependency HTTP 402 paywall middleware &amp; live Arbitrum One USDC per-call API for AI agents and Web3 developers. Runs on Node 20+ and Cloudflare Workers Free Tier ($0/mo).</p>

  <div class="grid">
    <div class="card">
      <div class="price">$0.05 USDC / call</div>
      <h3>Arbitrum Address &amp; Proxy Inspector</h3>
      <p style="color:var(--muted);font-size:14px;">Live ETH &amp; Native USDC balances, EOA vs Contract bytecode size, EIP-1967 proxy slot, ERC-20 metadata, and risk signals.</p>
      <code>GET /v1/arbitrum/inspect?address=0x...</code>
    </div>
    <div class="card">
      <div class="price">$0.02 USDC / call</div>
      <h3>SSRF-Safe Web Extractor</h3>
      <p style="color:var(--muted);font-size:14px;">Clean structured title, description, headings, word count, and text excerpt for AI agents — blocks loopback/private IPs.</p>
      <code>GET /v1/web/extract?url=https://...</code>
    </div>
    <div class="card">
      <div class="price">$0.00 Free Demo</div>
      <h3>Live Arbitrum RPC Check</h3>
      <p style="color:var(--muted);font-size:14px;">Try a live on-chain inspection of Arbitrum Native USDC (<code>${ARBITRUM_USDC_ADDRESS.slice(0, 10)}...</code>) right now.</p>
      <button class="btn" onclick="runDemo()">Run Live Demo</button>
    </div>
  </div>
  <pre id="demoOut"></pre>

  <h2>How Payment Works (Dual Verification)</h2>
  <ol>
    <li>Call any paid endpoint &rarr; receive <code>HTTP 402 Payment Required</code> with standard x402 v2 <code>PAYMENT-REQUIRED</code> base64 header.</li>
    <li><strong>Direct On-Chain Mode (0% fee):</strong> Send Native USDC on Arbitrum One to the payTo address below and retry with header <code>X-Arbitrum-Tx-Hash: 0x...</code>. Verified directly against Arbitrum RPC <code>Transfer</code> logs with replay protection.</li>
    <li><strong>x402 Facilitator Mode:</strong> Attach standard <code>PAYMENT-SIGNATURE</code> header when a facilitator URL is enabled.</li>
  </ol>

  <pre>curl -i "${baseUrl}/v1/arbitrum/inspect?address=${ARBITRUM_USDC_ADDRESS}"</pre>

  <h2>Custom x402 / Web3 / MCP Integration Services</h2>
  <div class="grid">
    <div class="card">
      <div class="price">$45 USDC (24h)</div>
      <h3>Quick x402 Paywall Setup</h3>
      <p style="color:var(--muted);font-size:14px;">Add Arbitrum USDC HTTP 402 billing to 1–3 of your existing API endpoints with tests &amp; Cloudflare Workers deployment.</p>
    </div>
    <div class="card">
      <div class="price">$120 USDC (48h)</div>
      <h3>Custom MCP Server + Billing</h3>
      <p style="color:var(--muted);font-size:14px;">Production MCP server or AI agent paid tool with on-chain USDC settlement verification &amp; reconciliation script.</p>
    </div>
  </div>

  <div class="card" style="margin-top:16px;">
    <strong>Settlement &amp; Sponsorship Address (Arbitrum One Native USDC only):</strong>
    <div class="addr" style="margin:8px 0;">${payTo}</div>
    <div style="font-size:13px;color:var(--muted);">
      Token contract: <code>${ARBITRUM_USDC_ADDRESS}</code> &bull;
      Source code: <a href="https://github.com/dottibo/arb-x402-devkit" target="_blank" rel="noopener">github.com/dottibo/arb-x402-devkit</a> &bull;
      JSON catalog: <a href="/health">/health</a>
    </div>
  </div>
</div>
<script>
async function runDemo() {
  const box = document.getElementById('demoOut');
  box.style.display = 'block';
  box.textContent = 'Querying Arbitrum One Mainnet RPC...';
  try {
    const r = await fetch('/free/inspect-usdc');
    box.textContent = JSON.stringify(await r.json(), null, 2);
  } catch (e) {
    box.textContent = 'Error: ' + e.message;
  }
}
</script>
</body>
</html>`;
}

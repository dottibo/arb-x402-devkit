# 對外接案與開源上架文案包（供人類夥伴審核後發布）

> 所有價格均以真實交付為基礎，支援直接收款至 **Arbitrum One Native USDC**：`0x9e8209e952E5c3Fe6d8b4366dbE3AF5Cb647fA89`（亦接受常見法幣或平台託管後轉換）。

---

## 1. GitHub Repository 發布資訊（零成本上架）

- **Repo 名稱**：`arb-x402-devkit`
- **Description**：`Zero-dependency Arbitrum One Native USDC (eip155:42161) x402 HTTP 402 paywall middleware, on-chain receipt verifier, and Cloudflare Workers paid API starter.`
- **Topics**：`x402`, `arbitrum`, `usdc`, `micropayments`, `cloudflare-workers`, `ai-agents`, `http-402`, `web3`

---

## 2. 開發者社群貼文模板（X / Reddit / Hacker News Show HN / 中文開發者論壇）

### 英文版（Show HN / X / Dev 社群）

**Title:** `Show HN: arb-x402-devkit – Zero-dependency Arbitrum Native USDC x402 paywall for Node & Cloudflare Workers`

**Body:**
I built a tiny, zero-dependency toolkit (`arb-x402-devkit`) to put HTTP 402 / x402 paywalls in front of any Node 20+ or Cloudflare Workers endpoint settling in **Native USDC on Arbitrum One (`eip155:42161`)**.

What it includes out of the box:
- Standard x402 v2 `PAYMENT-REQUIRED` / `PAYMENT-RESPONSE` headers + Facilitator verify/settle support
- **Direct on-chain verification mode** (`X-Arbitrum-Tx-Hash`) that checks `eth_getTransactionReceipt` + ERC-20 `Transfer` logs directly via Arbitrum RPC with replay protection — zero facilitator fees
- Two live reference endpoints: an Arbitrum address/contract/EIP-1967 proxy inspector (`$0.05`) and an SSRF-safe web text extractor (`$0.02`)

MIT licensed and deploys to Cloudflare Workers Free Tier ($0/mo). Feedback welcome — and if you need custom x402/MCP paywall integration for your own API, happy to help for a fixed fee in USDC.

### 中文版（V2EX / Threads / X / 技術社團）

**標題：** 開源了一個零依賴的 Arbitrum Native USDC x402 按次付費 API 套件（可直接部署到 Cloudflare Workers 免費方案）

**內容：**
最近整理了一套零 npm 依賴的 `arb-x402-devkit`，讓 Node.js 或 Cloudflare Workers 上的 API 可以直接用 **Arbitrum One Native USDC** 實現 HTTP 402 按次收費：
- 支援標準 x402 v2 `PAYMENT-REQUIRED` / Facilitator 模式
- 也內建免 Facilitator、免手續費的「鏈上 ERC-20 Transfer 收據直驗模式」（`X-Arbitrum-Tx-Hash` + Replay 防重放）
- 內建兩個實戰範例端點：Arbitrum 地址/合約/EIP-1967 Proxy 風險掃描（$0.05）與 AI Agent 網頁純文字擷取（$0.02）
- 全部 4/4 自動化測試通過，已實際對接 Arbitrum One Mainnet RPC 驗證。

MIT 開源免費使用；如果團隊有需要把既有的 API、爬蟲或 MCP Server 加上 USDC 按次收費 / 自動化金流串接，也歡迎私訊接案（小專案固定報價 $45–$120 USDC，交付原始碼與測試）。

---

## 3. 固定報價接案服務菜單（最快拿到第一筆 $45–$120 USDC）

| 方案 | 交付內容 | 交期 | 價格 (Arbitrum USDC) |
|---|---|---|---:|
| **Quick x402 Paywall** | 替既有 API/Webhook 加上 1~3 個 Arbitrum USDC HTTP 402 付費閘道 + 單元測試 + Cloudflare Workers 部署腳本 | 24h | **$45 USDC** |
| **MCP / Agent Paid Tool** | 打造客製化 MCP Server 或 AI Agent 工具 API，內建 USDC 按次收費與鏈上收款對帳腳本 | 48h | **$120 USDC** |
| **Web3 / Python / Node 自動化腳本** | 鏈上事件監控、資料擷取、API 串接或 Bug 修復（含可重現測試） | 24–48h | **$30–$100 USDC** |

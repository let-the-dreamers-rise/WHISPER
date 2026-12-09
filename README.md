# Whisper

**Code:** https://github.com/let-the-dreamers-rise/whisper · **Live app:** https://whisper-markets.vercel.app

**Hedge or call how far a stock gaps overnight after earnings, on Base. Results are settled from the SEC filing and the official open, not from a price feed.**

Live: **https://whisper-markets.vercel.app** · Embed demo: [/embed-demo.html](https://whisper-markets.vercel.app/embed-demo.html) · Chain: Base Sepolia (test USDC only, not for US persons)

---

## 1. The problem, in numbers

Earnings land at 4:05 PM ET, after the close. The stock next trades at 9:30 AM. Whatever the report says, holders take the whole move in one gap, and nobody can trade out in between.

We pulled every report since 2021 for the 10 stocks Whisper lists (198 reports, SEC EDGAR filing times + official close and next open):

| | |
|---|---|
| Average overnight gap | **±7.5%** |
| Reports that gapped more than 5% | **59%** |
| Reports that gapped more than 10% | **31%** |
| Largest | **Oracle, Sep 9 2025: +32.2%** |
| Most recent live example | **Salesforce, Dec 2 2026: −10.4%** (settled on Whisper) |

Coinbase now issues tokenized stocks on Base (AVGOc, CRMc, MUc, ~480 of them). Holding one, you have **no earnings options, no hedge, no way to express a view on the gap**. Options markets price the move, but they live in a brokerage, need approval and sell in 100-share contracts.

Base's own organiser asked in public who is building earnings prediction markets. Whisper is that.

## 2. The product

For each upcoming report, Whisper opens a market with five ranges on the close-to-next-open move (e.g. *falls more than 10%*, *falls 0 to 10%*, ... *rises more than 10%*).

- **Call the gap.** Back a range with USDC. It's a parimutuel pool: the crowd's split across ranges is a live, onchain "implied move", shown beside what the last 12 reports did.
- **Hedge your stock.** Tap *Hedge AVGOc*. Whisper reads your real Base mainnet balance and sizes a stake on the "falls" ranges that covers a typical drop.
- **Collect in USDC or in the stock.** Winners can take their payout as the tokenized stock itself, bought at the settled open price.
- **One tap, no gas.** With a Coinbase Smart Wallet, faucet + approve + stake go in one sponsored batch. You need zero ETH.
- **Embed anywhere.** One script tag puts the live gap card, with a "Hedge the gap" button, inside any broker, wallet or news page.

## 3. Where every number comes from

| Number | Source | How it is checked |
|---|---|---|
| Report time | SEC EDGAR 8-K acceptance timestamp (Item 2.02) | Accession number goes in the evidence file; anyone can open it on sec.gov |
| Previous close, next open | Official exchange close and open: Yahoo chart API, plus Alpha Vantage and Twelve Data | All answering sources must agree within 0.15%, or the settler refuses. Salesforce settled on Yahoo alone (flagged `single-source` in its evidence); the free keys for the other two are being added |
| Sanity bound | Coinbase tokenized-stock DEX price on Base mainnet | Settler refuses if the DEX price is more than 15% from the official open |
| Implied move | `impliedMoveBps()` on the contract, from pool sizes | Pure view function, no oracle |
| History | 5 years of EDGAR filings joined to official prices (`agent/history.ts`) | Committed in `agent/history.json` |

Every settlement writes an **evidence JSON** (filing, both price sources, computed move, bucket), publishes it at `/evidence/<chain>-<id>.json`, and commits its **sha256 onchain** with the proposal. Anyone can download it, hash it and re-run the check. See [docs/SETTLEMENT.md](docs/SETTLEMENT.md).

## 4. Try it in 60 seconds

1. Open **https://whisper-markets.vercel.app** and watch the hero replay Salesforce's real −10.4% gap.
2. Pick an open market (Lululemon and Chewy close Dec 8; Broadcom and Adobe Dec 9; Micron and Nike Dec 17).
3. Connect a **Coinbase Smart Wallet** (passkey, no extension, no ETH).
4. Choose a range and tap **Claim 100 tUSDC and back it**. One signature, gas paid by Whisper.
5. After the report, open the market: the result, the evidence link and **Collect** (USDC or stock) appear.

## 5. What is live

All contracts are on Base Sepolia and **verified on Sourcify**.

| Contract | Address | Role |
|---|---|---|
| WhisperMarkets | [`0xda8c8c46…06ed`](https://sepolia.basescan.org/address/0xda8c8c466becd945c1dc9a964928e56d7e8506ed) | Markets, pools, propose / dispute / finalize, claims |
| WhisperTimelock | [`0xaf69d3b5…7e66`](https://sepolia.basescan.org/address/0xaf69d3b5325723ea14581af10563ac0044177e66) | 24h public timelock; arbiter of disputes and owner |
| WhisperPaymaster | [`0xfaafa2cc…0683`](https://sepolia.basescan.org/address/0xfaafa2cc3e905f8050c80c4f9e50f63a1d100683) | ERC-4337 v0.6 paymaster, onchain allowlist |
| StockDesk | [`0x6fc035aa…ba5f`](https://sepolia.basescan.org/address/0x6fc035aaa6bcb783cb15988c58c872f42488ba5f) | Pays winners in stock at the settled open |
| TestUSDC | [`0xbc1d927e…a056`](https://sepolia.basescan.org/address/0xbc1d927eea3a0329494999d271a6d7a58566a056) | Faucet: 100 tUSDC per 12h |

**Markets:**

| # | Stock | Positions close (UTC) | State |
|---|---|---|---|
| 1 | Salesforce (CRM) | Dec 2 20:30 | **Settled −10.36%** from SEC accession 0001108524-26-000258 · [evidence](https://whisper-markets.vercel.app/evidence/84532-1.json) |
| 5 | Lululemon (LULU) | Dec 8 20:30 | Open |
| 6 | Chewy (CHWY) | Dec 8 20:30 | Open (reports **before** the open; positions close the evening before) |
| 2 | Broadcom (AVGO) | Dec 9 20:30 | Open |
| 3 | Adobe (ADBE) | Dec 9 20:30 | Open |
| 4 | Micron (MU) | Dec 17 20:30 | Open |
| 7 | Nike (NKE) | Dec 17 20:30 | Open |

**Gasless, proven on production:** a brand-new smart account holding 0 ETH claimed 100 tUSDC and approved in one sponsored user operation through the public Pimlico bundler: tx [`0x942d42bc…8eba`](https://sepolia.basescan.org/tx/0x942d42bc5c31b989af1e58adfa2c27e2cad2192b25af6c20360186e47a4e8eba). A call to any other contract is refused by the paymaster contract itself.

## 6. Architecture

```
          SEC EDGAR 8-K ─┐      Yahoo + Nasdaq ─┐     Base mainnet AVGOc price ─┐
                         ▼                      ▼                               ▼
                 ┌────────────────────── agent/settler.ts ─────────────────────────┐
                 │ build evidence → 2-source agreement → sanity bound → bucket     │
                 │ write /evidence/<id>.json, sha256 → propose(id, close, open, h) │
                 └───────────────────────────────┬─────────────────────────────────┘
                                                 ▼
 user ─ Coinbase Smart Wallet ─ sendCalls ─▶ WhisperMarkets (Base)
        │ (ERC-5792 batch)                  position → propose → [dispute → rule] → finalize → claim / claimInStock
        └─ paymasterService ─▶ /api/paymaster (ERC-7677) ─▶ WhisperPaymaster (allowlist: tUSDC, markets, desk)
                                                 │
                         WhisperTimelock (24h) ──┘ owner + dispute arbiter
 any site ─ <script src=…/embed.js> ─▶ /api/whisper (public JSON feed)
```

- **Contracts** (`contracts/`): `WhisperMarkets.sol` (465 lines), `WhisperPaymaster.sol`, `StockDesk.sol`, `Governance.sol`. Solidity 0.8, OpenZeppelin 5.
- **Settler agent** (`agent/`): evidence builder, price sources, EDGAR client, history builder. Runs once or in watch mode.
- **App** (`app/`): Next.js 15, wagmi + viem, Coinbase Smart Wallet, ERC-5792 batching, ERC-7677 paymaster service, OG images per market, embed script.

## 7. Trust model

| Risk | Defense |
|---|---|
| Settler posts a wrong result | Anyone can `dispute()` with their own close/open by posting the same bond within the 2h window. The evidence file is public and hashed onchain. |
| Arbiter abuse | The arbiter is the **24h public timelock**, not a key. Any ruling is visible a day before it executes. |
| Owner changes rules mid-market | Owner is the same timelock. New markets and date changes are scheduled publicly 24h ahead. |
| Report never happens / delayed | `delayReport()` moves the dates with a public reason; past `settleBy`, anyone can call `refundIfNoReport()` and everyone gets their stake back. |
| Paymaster drained by foreign calls | Paymaster decodes `execute` / `executeBatch` and accepts only calls to tUSDC, markets and desk with zero value, capped at 0.002 ETH per op. No server secret exists. |
| Thin market | Parimutuel: no market maker, no bad debt. If a range has no winners the pool refunds. |

Details: [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).

## 8. Why Base

- Coinbase tokenized stocks are on Base, so hedging the stock you actually hold, and paying out in it, is native here.
- Smart Wallet + paymasters make a first stake take one tap with zero ETH, which is the difference between a demo and something a stock holder will actually try.
- Settlement uses evidence instead of a price feed, so Whisper works for all ~480 Coinbase stocks, not only the 14 with Chainlink feeds.

## 9. Run it

```bash
npm install
npx hardhat test                      # contract tests
npx hardhat node &                    # local chain
npx hardhat run scripts/deploy.ts --network localhost
DEMO=1 bash scripts/rehearse.sh       # replays Broadcom's Sept 2026 report end to end
node app/sync.mjs                     # copy ABI, deployments, calendar, history into the app
cd app && npm install --legacy-peer-deps && npm run dev
```

Settling a live market (Base Sepolia):

```bash
DEPLOYER_KEY=0x… RPC=https://sepolia.base.org npx tsx agent/settler.ts once
```

## 10. Docs

- [docs/SETTLEMENT.md](docs/SETTLEMENT.md): market lifecycle, buckets, payouts, refunds
- [docs/EVIDENCE.md](docs/EVIDENCE.md): evidence file format and how to verify one yourself
- [docs/GASLESS.md](docs/GASLESS.md): paymaster and ERC-7677 service
- [docs/GOVERNANCE.md](docs/GOVERNANCE.md): the 24h timelock and how markets are scheduled
- [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md): what can go wrong and what stops it
- [docs/EMBED.md](docs/EMBED.md): the one-script-tag widget

## Compliance

Testnet only, with test USDC. Not available to US persons. No real money changes hands.

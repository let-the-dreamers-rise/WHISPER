# Settlement

A Whisper market is a parimutuel pool on one number: the close-to-next-open move of one stock across one earnings report.

```
move (bps) = (official open after the report − official close before it) × 10,000 / close
```

Integer math, truncated toward zero, on 1e8 prices (`WhisperMarkets.moveBps`).

## Lifecycle

| State | What happens | Who |
|---|---|---|
| **Open** | `position(id, bucket, amount)` adds USDC to a range. Minimum 0.10. Closes at `cutoff` (3:30 PM ET on report day, or the evening before for pre-open reporters like Chewy). | anyone |
| **Proposed** | After the report, `propose(id, accession, acceptedAt, close, open, evidenceURI)` with a bond. The filing time must fall in `[cutoff, reportBy]`, so nobody can position after the news. | anyone (the settler agent in practice) |
| **Disputed** | Inside the window (live: 2h), `dispute(id, altClose, altOpen)` with the same bond (live: 10 tUSDC). | anyone |
| **Resolved** | No dispute: `finalize(id)` after the window, proposer gets the bond back. Dispute: the arbiter (24h timelock) rules; the wrong side's bond goes to the right side. | anyone / timelock |
| **Refunding** | Nobody backed the winning range, the arbiter voids the result, or no result by `settleBy` (`refundIfNoReport`). Everyone gets every stake back, no fee. | anyone |

`delayReport` can move the dates up to twice, with a public reason, while the market is still open.

## Ranges

Edges are ascending bps thresholds, e.g. `[-1000, -500, 0, 500, 1000]` gives six ranges. A move exactly on an edge goes to the upper range. Wider edges for jumpier stocks: Lululemon and Chewy use ±8/16%.

## Payout

```
fee      = (total − winning pool) × feeBps / 10,000     # only on losing money, max 5% (live: 2%)
payout_i = stake_i × (total − fee) / winning pool
```

A winner never gets back less than their stake. `claimInStock` sends the payout to the StockDesk, which pays out the stock at the settled official open price (on testnet a mirror token; on mainnet this becomes a DEX route to the real Coinbase token).

## Implied move

`impliedMoveBps(id)` is the pool-weighted absolute midpoint of the ranges. Tail ranges use the edge plus half the neighbouring width. It's what the app shows as "Crowd whispers", and what `/api/whisper` and the embed serve.

## Tested

`test/WhisperMarkets.test.ts`, `test/WhisperMarkets.edges.test.ts` and `test/Solvency.test.ts`. The solvency test runs randomised markets (11 traders, random ranges, sizes, fee and result) and checks that claims + fee + dust always equal deposits.

# Threat model

| # | Threat | What stops it | Residual risk |
|---|---|---|---|
| 1 | Settler posts a wrong close/open | Public evidence + sha256 onchain; anyone disputes with an equal bond inside 2h; the wrong side loses its bond | Needs one honest watcher in the window. The settler itself also checks other people's proposals (`agent/settler.ts`). |
| 2 | Trading on the news | `propose` rejects a filing accepted before `cutoff`; positions close at 3:30 PM ET, 30 minutes before the bell | A leak earlier in the day. Same risk as listed options. |
| 3 | Arbiter rules dishonestly | Arbiter is a 24h timelock; the ruling is public a day before it executes | Proposer role is still one key; next step is a multisig proposer. |
| 4 | Owner changes rules mid-market | Owner is the same timelock; bond is locked per proposal at proposal time | — |
| 5 | Company moves its report date | `delayReport` (max twice, public reason); `refundIfNoReport` after `settleBy` | — |
| 6 | Nobody wins | Market refunds every stake, no fee | — |
| 7 | Rounding steals funds | Payout uses floor division; the randomised solvency test checks claims + fee + dust = deposits | Up to 1 unit (0.000001 USDC) of dust per winner stays in the contract. |
| 8 | Reentrancy on claim | `nonReentrant`, claimed flag set before transfer, SafeERC20 | — |
| 9 | Paymaster drained | Onchain allowlist (3 contracts, zero value), 0.002 ETH cap per op, no server secret | Someone can spend the tank on real Whisper stakes. That is the point of it. |
| 10 | Price source manipulated | Multiple sources must agree within 0.15%; DEX price within 15% of the official open | Single-source settlement is allowed only with an explicit flag, and the evidence says so. |
| 11 | US persons / real money | Testnet only, test USDC, notice on every page and in the embed | — |

Next steps to tighten: multisig as timelock proposer; zkTLS proofs of the EDGAR and price responses (Reclaim zkFetch) so the evidence is provable, not just checkable; Chainlink cross-check for the 14 stocks that have a feed.

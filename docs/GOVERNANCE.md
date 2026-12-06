# Governance

Whisper's admin and its dispute arbiter are the same contract: **WhisperTimelock**, an OpenZeppelin `TimelockController` with a **24-hour** minimum delay ([0xaf69d3b5…7e66](https://sepolia.basescan.org/address/0xaf69d3b5325723ea14581af10563ac0044177e66)).

| Power | Before | Now |
|---|---|---|
| Rule on disputes (`rule`) | deployer key | timelock (since Dec 6 2026) |
| Create / delay markets, set bond, fee sink, stock router | deployer key | timelock, once the queued `acceptOwnership` executes (ready Dec 6 2026 20:48 UTC) |

- **Proposer:** the deployer (can schedule, can't execute early).
- **Executor:** anyone, once the delay has passed.
- Every action is a public `CallScheduled` event a full day before it can happen, so a bad ruling or a rule change can be seen, and users can leave, before it takes effect.

## How a new market is opened now

```bash
DEPLOYER_KEY=… npx tsx scripts/create-markets.ts ORCL          # schedules createMarket on the timelock
DEPLOYER_KEY=… npx tsx scripts/create-markets.ts execute ORCL  # 24h later (any key can execute)
```

The script notices who owns the contract: before the handover it creates directly, after it goes through the timelock.

Earnings dates are known weeks ahead, so the 24h delay costs nothing.

## Tested

`test/Governance.test.ts`: handover only after 24h, deployer locked out afterwards, markets created only through a matured schedule, rulings only through the timelock, delays under 24h refused.

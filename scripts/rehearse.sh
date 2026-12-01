#!/usr/bin/env bash
# End-to-end rehearsal on a local chain against a REAL past report:
# Broadcom's Sept 2026 earnings 8-K, settled from live SEC + price data.
set -euo pipefail
cd "$(dirname "$0")/.."
LOG=${LOG:-/tmp/whisper-node.log}
pkill -f "hardhat node" || true; sleep 1
INITIAL_DATE=2026-09-01T00:00:00Z npx hardhat node --port 8545 >"$LOG" 2>&1 &
sleep 7
export DEPLOYER_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 # hardhat account #0 (public test key)
export NODE_NO_WARNINGS=1
rpc(){ curl -s -X POST localhost:8545 -H content-type:application/json -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$2}" >/dev/null; }
TICKERS=${TICKERS:-AVGO} DISPUTE_WINDOW=3600 npx tsx scripts/deploy.ts | tail -1
MARKETS_FILE=scripts/rehearsal-markets.json npx tsx scripts/create-markets.ts
npx tsx scripts/_stake.mts
rpc evm_setNextBlockTimestamp '[1788447600]'; rpc evm_mine '[]'   # 2026-09-03 15:00 UTC, after the open
npx tsx agent/settler.ts once
rpc evm_increaseTime '[3700]'; rpc evm_mine '[]'                   # dispute window passes
npx tsx agent/settler.ts once
npx tsx scripts/_stake.mts claim
if [ "${DEMO:-}" = "1" ]; then
  # bring the chain to today and open the real calendar alongside the settled replay
  rpc evm_setNextBlockTimestamp "[$(date +%s)]"; rpc evm_mine '[]'
  npx tsx scripts/create-markets.ts
  npx tsx scripts/_seed.mts
fi

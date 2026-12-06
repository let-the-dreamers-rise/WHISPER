# Gasless one tap

A first-time user with a Coinbase Smart Wallet and **zero ETH** can claim test USDC, approve and back a range in **one signature**.

## Pieces

- **Batch:** the app sends `wallet_sendCalls` (ERC-5792) with up to three calls: `faucet()` if the wallet has never claimed, `approve`, `position`.
- **Sponsor:** the same request carries `paymasterService: { url: "<site>/api/paymaster" }` (ERC-7677).
- **Service** (`app/app/api/paymaster/route.ts`): answers `pm_getPaymasterStubData` and `pm_getPaymasterData`. It checks EntryPoint v0.6 and chain 84532, decodes the smart-account calldata, and returns `paymasterAndData = WhisperPaymaster` only if every call targets a Whisper contract.
- **Contract** (`contracts/WhisperPaymaster.sol`, [0xfaafa2cc…0683](https://sepolia.basescan.org/address/0xfaafa2cc3e905f8050c80c4f9e50f63a1d100683)): `validatePaymasterUserOp` repeats the same check onchain. It decodes `execute(address,uint256,bytes)` and `executeBatch((address,uint256,bytes)[])` and accepts only tUSDC, WhisperMarkets and StockDesk as targets, with zero ETH value and at most 0.002 ETH of gas per op.

## Why there is no signer key

Most verifying paymasters sign each op with a server key. Whisper's rule lives in the contract, so the server holds no secret: anyone can call the service, and the worst they can do is pay for someone's Whisper stake. The tank is topped up with `FUND=0.01 npx tsx scripts/deploy-paymaster.ts`.

## Proven

`scripts/_paymaster-e2e.mts` builds a fresh smart account with 0 ETH, sends faucet + approve through the public Pimlico bundler using the production service, and checks that a call to any other contract is refused. Live tx: [0x942d42bc…8eba](https://sepolia.basescan.org/tx/0x942d42bc5c31b989af1e58adfa2c27e2cad2192b25af6c20360186e47a4e8eba). Contract rules are covered in `test/WhisperPaymaster.test.ts`.

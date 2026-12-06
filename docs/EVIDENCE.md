# Evidence

Every result Whisper posts comes with a public evidence file, and its hash goes onchain with the result.

## Where it comes from

1. **The report.** `findEarningsFiling` asks SEC EDGAR for the company's 8-K with Item 2.02 ("Results of Operations") accepted inside the market's report window. The acceptance timestamp decides which sessions the gap runs between (`sessionsAround`): after 4 PM ET means that day's close → next session's open; before 9:30 AM ET means the previous close → that morning's open. Weekends and holidays roll forward.
2. **The prices.** Official daily close and open from every configured source (Yahoo chart API; Alpha Vantage and Twelve Data with free keys). The median is used and all sources must agree within 0.15%, or the settler refuses.
3. **The sanity bound.** The live price of the Coinbase tokenized stock on Base mainnet. If it is more than 15% away from the official open, the settler refuses.

## The file

`/evidence/<chainId>-<marketId>.json`, for example [84532-1.json](https://whisper-markets.vercel.app/evidence/84532-1.json):

```json
{
  "ticker": "CRM",
  "filing": { "accession": "0001108524-26-000258", "acceptedAtISO": "2026-12-02T21:06:37.000Z", "items": "2.02,9.01", "url": "https://www.sec.gov/Archives/edgar/data/1108524/000110852426000258/" },
  "prevCloseDate": "2026-12-02", "openDate": "2026-12-03",
  "prevClose": 192.37, "open": 172.44, "moveBps": -1036,
  "quotes": [{ "source": "Yahoo Finance", "url": "…" }],
  "failedSources": ["Alpha Vantage: no ALPHAVANTAGE_KEY", "Twelve Data: no TWELVEDATA_KEY"],
  "agreement": "single-source"
}
```

The URI posted onchain is `https://whisper-markets.vercel.app/evidence/84532-1.json#sha256=<hash>`.

## Check one yourself

```bash
curl -s https://whisper-markets.vercel.app/evidence/84532-1.json | sha256sum
# b30351c033bda325f7fab2da21df5be8517922ce687c5ff43ed3d1eac3676858
```

Compare with the `evidenceURI` in `getProposal(1)` on [WhisperMarkets](https://sepolia.basescan.org/address/0xda8c8c466becd945c1dc9a964928e56d7e8506ed#readContract), open the SEC filing, and check the two prices on any chart. If you disagree, call `dispute` inside the window.

## Honest status

Salesforce settled on one source because the free keys for the second and third sources weren't configured yet. The evidence says so (`"agreement": "single-source"`), and the settler only allows that with an explicit `ALLOW_SINGLE_SOURCE=1`.

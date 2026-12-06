# Embed

Put the crowd's expected earnings gap, with a one-tap hedge, into any page:

```html
<script src="https://whisper-markets.vercel.app/embed.js" data-ticker="AVGO"></script>
<!-- options: data-theme="light" · data-width="360" -->
```

- Renders in a **shadow root** right after the tag, so the host page's CSS can't break it and it can't break the host page.
- Reads the public feed `GET /api/whisper` (CORS open, cached 30s) and refreshes every 30 seconds.
- Shows: crowd's implied move, the stock's average over its last 12 reports, crowd vs history per range, countdown, and **Hedge the gap →** (opens the market with `?ref=embed`).
- No cookies, no tracking, no wallet code on the host page.

Live demo: [/embed-demo.html](https://whisper-markets.vercel.app/embed-demo.html), an example broker earnings calendar.

## The feed

```
GET /api/whisper        every market
GET /api/whisper?id=2   one market
```

Each market: `id, ticker, status, cutoff, impliedMoveBps, historyAvgMoveBps, historyReports, buckets[{label, crowdOdds, historyHitRate}]`. Free for any app or agent.

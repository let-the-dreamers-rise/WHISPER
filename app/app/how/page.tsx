import Link from "next/link";
import type { Metadata } from "next";
import deployments from "@/lib/generated/deployments.json";
import { APP_CSS, scanAddr } from "@/lib/ui";
import { PageHead } from "@/components/MarketCard";

export const metadata: Metadata = { title: "How it works · Whisper", description: "From the SEC filing to the official open: how every Whisper market is settled, disputed and paid." };
const dep = (deployments as any)["84532"];

const STEPS = [
  ["Positions close", "At 3:30 PM ET on report day, half an hour before the bell. For companies that report before the open, the evening before. Nobody can position after the news."],
  ["The filing sets the clock", "The settler finds the company's 8-K with Item 2.02 on SEC EDGAR and its exact acceptance time. A filing outside the market's report window can't be used."],
  ["Close and open, from the source", "It takes the official close before the filing and the official open after it from independent sources that must agree within 0.15%, checks them against the stock's live price on Base, and writes an evidence file."],
  ["Posted with a bond", "The result goes onchain with the SEC accession, both prices and the evidence file's sha256. The poster locks a 10 tUSDC bond."],
  ["Two hours to challenge", "Anyone can dispute with their own prices and the same bond. A dispute is ruled by a 24-hour public timelock, and the wrong side loses its bond to the right side."],
  ["Collect", "Winners split the pool by stake. The fee (2%) comes only from losing money. Collect in USDC, or in the stock itself at the price it opened at. If nobody backed the winning range, everyone is refunded."],
];

const FAQ = [
  ["Is this real money?", "No. Whisper runs on Base Sepolia with test USDC that has no value. You get 100 tUSDC free every 12 hours, and Whisper pays the gas."],
  ["Who can use it?", "Anyone outside the United States. Whisper does not offer trading to US persons."],
  ["What if the company moves its report?", "The market can be pushed back up to twice, publicly, with a reason. Your position stays and the new close time applies. If no result is posted by the deadline, anyone can trigger a full refund."],
  ["What if nobody picked the right range?", "Every stake is refunded in full, with no fee."],
  ["Why not use a price oracle?", "Only 14 of the ~480 Coinbase tokenized stocks have a Chainlink feed. Settling from public records works for all of them, and anyone can check the records."],
  ["Can Whisper change the rules mid-market?", "Every admin action goes through a 24-hour public timelock, and the bond is fixed when a result is posted. You see any change a day before it can happen."],
  ["What does “crowd whispers” mean?", "The pool-weighted expected size of the gap, read straight from the contract. It's what people with money in the market think will happen."],
];

export default function HowPage() {
  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="How it works" title="No oracle. Evidence.">
        Whisper settles each market from records anyone can check: the SEC filing and the official close and open.
      </PageHead>
      <div className="grid3">
        {STEPS.map(([h, p], i) => (
          <div key={h} className="card">
            <div className="mono tiny accent">0{i + 1}</div>
            <h2 style={{ fontSize: 22, margin: "18px 0 8px" }}>{h}</h2>
            <p className="small muted" style={{ margin: 0 }}>{p}</p>
          </div>
        ))}
      </div>

      <div className="sec2">
        <h2>Check it yourself</h2>
        <p className="lead">Every posted result has a public evidence file. The <Link href="/results">Results</Link> page fetches it, hashes it in your browser and compares it with the hash onchain.</p>
        <pre className="code">{`curl -s https://whisper-markets.vercel.app/evidence/84532-1.json | sha256sum
# b30351c033bda325f7fab2da21df5be8517922ce687c5ff43ed3d1eac3676858`}</pre>
      </div>

      <div className="sec2">
        <h2>Who controls what</h2>
        <div className="card" style={{ padding: "14px 10px", overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Power</th><th>Held by</th><th className="hide-sm">Why it&apos;s safe</th></tr></thead>
            <tbody>
              <tr><td>Post a result</td><td>Anyone, with a bond</td><td className="hide-sm small muted">Wrong results get disputed and the bond is lost.</td></tr>
              <tr><td>Rule on a dispute</td><td><a href={scanAddr(dep?.timelock)} target="_blank" rel="noreferrer">24h timelock ↗</a></td><td className="hide-sm small muted">Every ruling is public a day before it executes.</td></tr>
              <tr><td>Open or delay a market</td><td><a href={scanAddr(dep?.timelock)} target="_blank" rel="noreferrer">24h timelock ↗</a></td><td className="hide-sm small muted">Scheduled in public; reports are known weeks ahead.</td></tr>
              <tr><td>Pay for gas</td><td><a href={scanAddr(dep?.paymaster)} target="_blank" rel="noreferrer">Paymaster ↗</a></td><td className="hide-sm small muted">Sponsors only calls to Whisper contracts, checked onchain.</td></tr>
              <tr><td>Hold the money</td><td><a href={scanAddr(dep?.markets)} target="_blank" rel="noreferrer">Markets contract ↗</a></td><td className="hide-sm small muted">Verified source. Claims, fee and dust always add up to deposits (tested).</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="sec2 faq">
        <h2>Questions</h2>
        {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
    </div>
  );
}

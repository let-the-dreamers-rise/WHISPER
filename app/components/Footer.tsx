import Link from "next/link";
import deployments from "@/lib/generated/deployments.json";

const dep = (deployments as Record<string, { markets: string; usdc: string; desk?: string }>)["84532"];
const scan = (a?: string) => (a ? `https://sepolia.basescan.org/address/${a}` : "#");

const CSS = `
.footer{position:relative;margin-top:120px;border-top:1px solid var(--line);overflow:hidden;z-index:1}
.footer .cols{max-width:1240px;margin:0 auto;padding:56px 24px 0;display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;gap:32px}
.footer h4{font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--faint);margin:0 0 14px;font-weight:600}
.footer a{display:block;text-decoration:none;color:var(--muted);font-size:15px;padding:5px 0;transition:color .2s,transform .3s var(--spring)}
.footer a:hover{color:var(--text);transform:translateX(3px)}
.footer .pitch{font-family:var(--display);font-size:26px;line-height:1.1;letter-spacing:-.01em;max-width:340px;margin:0}
.footer .word{font-family:var(--display);font-weight:600;font-size:clamp(96px,23vw,340px);line-height:.8;letter-spacing:-.04em;text-align:center;margin:56px 0 -0.12em;
  background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 85%);-webkit-background-clip:text;background-clip:text;color:transparent;user-select:none}
.footer .legal{max-width:1240px;margin:0 auto;padding:18px 24px 26px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-family:var(--mono);font-size:11px;letter-spacing:.06em;color:var(--faint);text-transform:uppercase;border-top:1px solid var(--line)}
@media (max-width:820px){.footer .cols{grid-template-columns:1fr 1fr}.footer .cols>div:first-child{grid-column:1/-1}}
`;

export function Footer() {
  return (
    <footer className="footer">
      <style>{CSS}</style>
      <div className="cols">
        <div>
          <p className="pitch">Settled from the SEC filing and the official open. Not from an oracle.</p>
          <p className="small muted" style={{ maxWidth: 340, marginTop: 14 }}>Works for every Coinbase tokenized stock on Base, including the ones with no price feed.</p>
        </div>
        <div>
          <h4>Product</h4>
          <Link href="/markets">Markets</Link>
          <Link href="/hedge">Hedge your stocks</Link>
          <Link href="/portfolio">Portfolio</Link>
          <Link href="/live">Watch it settle</Link>
          <Link href="/results">Results</Link>
          <Link href="/leaders">Leaderboard</Link>
          <Link href="/calendar">Earnings calendar</Link>
          <Link href="/how">How it works</Link>
          <Link href="/developers">Developers: feed, risk API, embed</Link>
        </div>
        <div>
          <h4>Proof</h4>
          <a href={scan(dep?.markets)} target="_blank" rel="noreferrer">Markets contract ↗</a>
          <a href={dep?.markets ? `https://repo.sourcify.dev/84532/${dep.markets}` : "#"} target="_blank" rel="noreferrer">Verified source ↗</a>
          <a href="https://github.com/let-the-dreamers-rise/whisper" target="_blank" rel="noreferrer">Open source on GitHub ↗</a>
          <a href="/evidence/84532-1.json" target="_blank" rel="noreferrer">Latest evidence ↗</a>
          <a href={scan((dep as any)?.timelock)} target="_blank" rel="noreferrer">24h public timelock ↗</a>
        </div>
        <div>
          <h4>Rules</h4>
          <a href={scan(dep?.usdc)} target="_blank" rel="noreferrer">Test USDC only ↗</a>
          <span className="small muted" style={{ display: "block", padding: "5px 0" }}>Not available to US persons</span>
          <span className="small muted" style={{ display: "block", padding: "5px 0" }}>Fee only on the losing side</span>
        </div>
      </div>
      <div className="word" aria-hidden>whisper</div>
      <div className="legal">
        <span>Base Sepolia · chain 84532</span>
        <span>Earnings gap markets · 2026</span>
      </div>
    </footer>
  );
}

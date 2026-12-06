import { expect } from "chai";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { sessionsAround } from "../agent/evidence";
import { ISSUERS, nyDate, type DailyBar } from "../agent/sources";

// Off-chain half of settlement, checked on recorded data (no network).
const evidenceRaw = readFileSync("app/public/evidence/84532-1.json");
const evidence = JSON.parse(evidenceRaw.toString());
const history = JSON.parse(readFileSync("agent/history.json", "utf8")).data as Record<string, { reports: any[]; avgAbsMoveBps: number }>;
const calendar = JSON.parse(readFileSync("agent/markets.json", "utf8")).markets as any[];
const ts = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const moveBps = (c: number, o: number) => {
  // same integer math as WhisperMarkets.moveBps on 1e8 prices (Solidity truncates toward zero)
  const C = BigInt(Math.round(c * 1e8)), O = BigInt(Math.round(o * 1e8));
  return Number(((O - C) * 10_000n) / C);
};

const bars: DailyBar[] = [
  { date: "2026-11-26", open: 0, close: 0 }, // Thanksgiving week: no bar on the 27th? keep a gap to test skipping
  { date: "2026-11-30", open: 1, close: 1 },
  { date: "2026-12-01", open: 2, close: 2 },
  { date: "2026-12-02", open: 3, close: 192.37 },
  { date: "2026-12-03", open: 172.44, close: 4 },
  { date: "2026-12-04", open: 5, close: 5 },
  { date: "2026-12-07", open: 6, close: 6 },
];

describe("Evidence and settlement inputs", () => {
  describe("which sessions a report sits between", () => {
    it("after-close filing (Salesforce, 4:06 PM ET): close that day, open the next day", () => {
      const { prev, next } = sessionsAround(bars, ts("2026-12-02T21:06:37Z"));
      expect(prev!.date).to.equal("2026-12-02");
      expect(next!.date).to.equal("2026-12-03");
    });

    it("pre-open filing (Chewy-style, 6:04 AM ET): previous close, open that same morning", () => {
      const { prev, next } = sessionsAround(bars, ts("2026-12-03T11:04:00Z"));
      expect(prev!.date).to.equal("2026-12-02");
      expect(next!.date).to.equal("2026-12-03");
    });

    it("Friday after-close filing rolls over the weekend to Monday's open", () => {
      const { prev, next } = sessionsAround(bars, ts("2026-12-04T21:10:00Z"));
      expect(prev!.date).to.equal("2026-12-04");
      expect(next!.date).to.equal("2026-12-07");
    });

    it("skips a market holiday gap", () => {
      const { prev, next } = sessionsAround(bars, ts("2026-11-26T21:10:00Z"));
      expect(prev!.date).to.equal("2026-11-26");
      expect(next!.date).to.equal("2026-11-30");
    });

    it("no next session yet means nothing to settle", () => {
      const { next } = sessionsAround(bars, ts("2026-12-07T21:10:00Z"));
      expect(next).to.equal(undefined);
    });

    it("dates are New York dates, not UTC (9 PM ET is already tomorrow in UTC)", () => {
      expect(nyDate(ts("2026-12-03T02:00:00Z"))).to.equal("2026-12-02");
    });
  });

  describe("the live Salesforce evidence file", () => {
    it("is byte-identical to the file hashed onchain", () => {
      expect(createHash("sha256").update(evidenceRaw).digest("hex")).to.equal(
        "b30351c033bda325f7fab2da21df5be8517922ce687c5ff43ed3d1eac3676858",
      );
    });

    it("its move matches the contract's integer math: -1036 bps", () => {
      expect(moveBps(evidence.prevClose, evidence.open)).to.equal(evidence.moveBps);
      expect(evidence.moveBps).to.equal(-1036);
    });

    it("the filing is an earnings 8-K (Item 2.02) accepted after the 4 PM ET close", () => {
      expect(evidence.filing.items.split(",")).to.include("2.02");
      expect(evidence.filing.acceptedAtISO).to.equal(new Date(evidence.filing.acceptedAt * 1000).toISOString());
      expect(evidence.filing.url).to.contain(evidence.filing.accession.replace(/-/g, ""));
      const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(new Date(evidence.filing.acceptedAt * 1000)));
      expect(etHour).to.be.at.least(16);
    });

    it("says honestly that it used one price source", () => {
      expect(evidence.agreement).to.equal("single-source");
      expect(evidence.quotes).to.have.length(1);
      expect(evidence.failedSources).to.have.length(2);
    });

    it("dates sit on either side of the filing", () => {
      expect(evidence.prevCloseDate).to.equal(nyDate(evidence.filing.acceptedAt));
      expect(evidence.openDate > evidence.prevCloseDate).to.equal(true);
    });
  });

  describe("five years of history behind the 'history says' numbers", () => {
    const all = Object.values(history).flatMap((h) => h.reports);

    it("covers every listed stock with at least 12 reports", () => {
      for (const m of calendar) expect(history[m.ticker]?.reports.length ?? 0, m.ticker).to.be.at.least(12);
    });

    it("every recorded move matches its close and open (within 3 bps: prices are stored rounded to the cent)", () => {
      for (const r of all) expect(Math.abs(moveBps(r.prevClose, r.open) - r.moveBps), r.accession).to.be.at.most(3);
    });

    it("every report has a unique SEC accession", () => {
      const ids = all.map((r) => r.accession);
      expect(new Set(ids).size).to.equal(ids.length);
      for (const id of ids) expect(id).to.match(/^\d{10}-\d{2}-\d{6}$/);
    });

    it("the average absolute gap is what the README claims (±7.5% over 198 reports)", () => {
      const avg = all.reduce((s, r) => s + Math.abs(r.moveBps), 0) / all.length;
      expect(all.length).to.equal(198);
      expect(Math.round(avg / 10) / 10).to.equal(7.5);
    });

    it("per-stock averages match their reports", () => {
      for (const [t, h] of Object.entries(history)) {
        const avg = h.reports.reduce((s: number, r: any) => s + Math.abs(r.moveBps), 0) / h.reports.length;
        expect(Math.abs(avg - h.avgAbsMoveBps), t).to.be.at.most(1);
      }
    });
  });

  describe("market calendar", () => {
    it("every market has ordered dates, ascending edges and a fee within the 5% cap", () => {
      for (const m of calendar) {
        expect(ts(m.cutoff) < ts(m.reportBy) && ts(m.reportBy) < ts(m.settleBy), m.ticker).to.equal(true);
        for (let i = 1; i < m.edges.length; i++) expect(m.edges[i] > m.edges[i - 1], m.ticker).to.equal(true);
        expect(m.feeBps).to.be.at.most(500);
      }
    });

    it("positions close at 3:30 PM ET, before any after-close report", () => {
      for (const m of calendar) {
        const et = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(m.cutoff));
        expect(et, m.ticker).to.equal("15:30");
      }
    });

    it("every listed stock has an SEC CIK and a real Coinbase token address", () => {
      for (const m of calendar) {
        expect(ISSUERS[m.ticker], m.ticker).to.not.equal(undefined);
        expect(ISSUERS[m.ticker].b20.toLowerCase().startsWith("0xb2000000000000000000")).to.equal(true);
      }
    });
  });
});

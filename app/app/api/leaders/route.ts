// Public leaderboard: every wallet that has positioned, rebuilt from onchain events.
import { readLeaders } from "@/lib/leaders";

export const revalidate = 60;

export async function GET() {
  try {
    return Response.json(await readLeaders(), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "s-maxage=60, stale-while-revalidate=120" } });
  } catch (e: any) {
    return Response.json({ error: e?.shortMessage ?? e?.message ?? "read failed" }, { status: 502 });
  }
}

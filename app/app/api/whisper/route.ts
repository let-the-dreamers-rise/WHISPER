// The Whisper feed: the crowd's expected earnings gap for every market, next to the
// company's own history. Free JSON for other apps and agents on Base.
//   GET /api/whisper          all markets
//   GET /api/whisper?id=3     one market
import { readWhispers } from "@/lib/server";

export const revalidate = 30;

export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id")) || undefined;
  try {
    const data = await readWhispers(id);
    return Response.json(
      { source: "Whisper markets on Base", impliedMoveNote: "pool-weighted expected absolute move, in basis points", data },
      { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch (e: any) {
    return Response.json({ error: e?.shortMessage ?? "read failed" }, { status: 502 });
  }
}

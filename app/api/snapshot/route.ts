import { authorized } from "@/lib/token";
import { getAccounts, getGoals, getSettings, computePlan, getTxStats, getRecentTransactions } from "@/lib/data";

// Read-only financial snapshot for the Google Sheet sync (scripts/gsheet-sync.gs).
// Outside the cookie login (see proxy.ts), so it is gated by its own bearer token instead.
export async function GET(req: Request) {
  if (!authorized(req.headers.get("authorization"), process.env.SNAPSHOT_TOKEN)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const [accounts, goals, settings, plan, stats, recent] = await Promise.all([
    getAccounts(), getGoals(), getSettings(), computePlan(), getTxStats(), getRecentTransactions(50),
  ]);
  return Response.json(
    { generated_at: new Date().toISOString(), about_me: settings.about_me, accounts, goals, plan, stats, recent },
    { headers: { "Cache-Control": "no-store" } },
  );
}


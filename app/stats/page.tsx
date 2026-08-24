import Link from "next/link";
import { getAnalytics, getMonthBreakdown, getTransactionsForMonth, money } from "@/lib/data";
import { Amount } from "../amount";

export const dynamic = "force-dynamic";

// Validated categorical/sequential hues (dataviz skill).
const INCOME = "#008300";
const SPEND = "#e34948";
const BLUE = "#2a78d6";

const shift = (ym: string, by: number) =>
  new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
const monthLabel = (ym: string) => new Date(ym + "-01").toLocaleString("en", { month: "long", year: "numeric" });
const shortMonth = (ym: string) => new Date(ym + "-01").toLocaleString("en", { month: "short" });
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${Math.round(n)}`);

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const nowYm = new Date().toISOString().slice(0, 7);
  const ym = /^\d{4}-\d{2}$/.test(month ?? "") ? month! : nowYm;

  const [b, rows, overview] = await Promise.all([
    getMonthBreakdown(ym), getTransactionsForMonth(ym), getAnalytics(),
  ]);

  // group spend rows per category for the drill-down
  const byCat = new Map<string, typeof rows>();
  for (const r of rows) {
    if (r.category === "Transfer" || Number(r.amount) >= 0) continue;
    const c = r.category || "Uncategorized";
    const arr = byCat.get(c) ?? [];
    arr.push(r);
    byCat.set(c, arr);
  }

  const isCurrent = ym === nowYm;
  const dayNo = isCurrent ? new Date().getDate() : b.daily.length;
  const dailyAvg = b.totalSpend / Math.max(1, dayNo);
  const maxDay = Math.max(1, ...b.daily.map((d) => d.spend));

  return (
    <main className="flex flex-col gap-5 p-4">
      {/* Month nav */}
      <div className="flex items-center justify-between pt-2">
        <Link href={`/stats?month=${shift(ym, -1)}`} className="rounded-lg border px-3 py-1 text-sm">←</Link>
        <h1 className="text-lg font-semibold">{monthLabel(ym)}</h1>
        <Link href={`/stats?month=${shift(ym, 1)}`} className={`rounded-lg border px-3 py-1 text-sm ${ym >= nowYm ? "pointer-events-none opacity-30" : ""}`}>→</Link>
      </div>

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-3">
        <Tile label="Spent" value={money(b.totalSpend)} amount />
        <Tile label="Daily average" value={money(dailyAvg)} amount />
        <Tile label="Income" value={money(b.totalIncome)} amount tone="text-green-600" />
        <Tile label="Net" value={money(b.net)} amount tone={b.net >= 0 ? "text-green-600" : "text-red-600"} />
      </section>

      {/* Daily spending trend */}
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold">Daily spending</h2>
        {b.totalSpend === 0 ? (
          <p className="text-sm text-neutral-500">No spending this month.</p>
        ) : (
          <svg viewBox={`0 0 340 120`} className="w-full" role="img" aria-label="Spending per day">
            {b.daily.map((d, i) => {
              const w = (340 - 8) / b.daily.length;
              const h = (d.spend / maxDay) * 96;
              const isToday = isCurrent && d.day === dayNo;
              return (
                <g key={d.day}>
                  <rect x={4 + i * w} y={104 - h} width={Math.max(1, w - 1.5)} height={h} rx="1.5"
                    fill={isToday ? SPEND : BLUE}>
                    <title>Day {d.day}: {money(d.spend)}</title>
                  </rect>
                </g>
              );
            })}
            <line x1="4" x2="336" y1="104" y2="104" stroke="#d4d4d4" strokeWidth="1" />
            <text x="4" y="116" fontSize="9" fill="#8a8a86">1</text>
            <text x="330" y="116" fontSize="9" fill="#8a8a86" textAnchor="end">{b.daily.length}</text>
          </svg>
        )}
      </section>

      {/* Category drill-down */}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-neutral-500">Where it went — tap to expand</h2>
        {b.categories.length === 0 && <p className="text-sm text-neutral-500">No spending recorded.</p>}
        {b.categories.map((c) => (
          <details key={c.category} className="rounded-xl border bg-white">
            <summary className="cursor-pointer p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{c.category} <span className="text-xs text-neutral-400">×{c.count}</span></span>
                <span><Amount>{money(c.total)}</Amount> <span className="text-xs text-neutral-400">{Math.round(c.pct)}%</span></span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-neutral-100">
                <div className="h-2 rounded-full" style={{ width: `${Math.max(3, c.pct)}%`, background: BLUE }} />
              </div>
            </summary>
            <div className="flex flex-col gap-1 border-t p-3">
              {(byCat.get(c.category) ?? []).map((t) => (
                <div key={t.id} className="flex justify-between text-xs">
                  <span className="truncate text-neutral-600">
                    {t.occurred_on.slice(5)} · {t.note || "—"}{t.accounts?.name ? ` · ${t.accounts.name}` : ""}
                  </span>
                  <span className="font-medium text-red-600"><Amount>{money(Math.abs(Number(t.amount)))}</Amount></span>
                </div>
              ))}
            </div>
          </details>
        ))}
      </section>

      {/* Per-account breakdown */}
      {b.accounts.length > 0 && (
        <section className="rounded-xl border bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold">By account</h2>
          <div className="flex flex-col gap-2">
            {b.accounts.map((a) => {
              const max = Math.max(1, ...b.accounts.map((x) => x.spend));
              return (
                <div key={a.name} className="flex items-center gap-2">
                  <span className="w-24 truncate text-xs text-neutral-600">{a.name}</span>
                  <div className="h-4 flex-1 rounded-full bg-neutral-100">
                    <div className="h-4 rounded-full" style={{ width: `${Math.max(3, (a.spend / max) * 100)}%`, background: SPEND }} />
                  </div>
                  <span className="w-16 text-right text-xs font-medium"><Amount>{money(a.spend)}</Amount></span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Income vs spend detail */}
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold">Income & top merchants</h2>
        <div className="flex justify-between text-sm">
          <span className="text-neutral-500">Salary / payslip</span>
          <span className="text-green-600"><Amount>{money(b.income.salary)}</Amount></span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-neutral-500">Other income</span>
          <span className="text-green-600"><Amount>{money(b.income.other)}</Amount></span>
        </div>
        <h3 className="mb-1 mt-3 text-xs font-semibold text-neutral-500">Top merchants</h3>
        {b.topMerchants.length === 0 && <p className="text-xs text-neutral-400">None yet.</p>}
        {b.topMerchants.map((m) => (
          <div key={m.name} className="flex justify-between text-sm">
            <span className="truncate text-neutral-600">{m.name} <span className="text-xs text-neutral-400">×{m.count}</span></span>
            <span className="font-medium"><Amount>{money(m.total)}</Amount></span>
          </div>
        ))}
      </section>

      {/* 6-month overview (fixed, rolling) */}
      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-1 text-sm font-semibold">Last 6 months</h2>
        <div className="mb-2 flex gap-4 text-xs text-neutral-600">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} /> Income</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEND }} /> Spending</span>
        </div>
        <OverviewChart months={overview.months} />
      </section>

      <p className="text-xs text-neutral-400">Transfers between your own accounts are excluded.</p>
    </main>
  );

  function OverviewChart({ months }: { months: { ym: string; spend: number; income: number }[] }) {
    const W = 340, H = 160, PAD = 20, BOTTOM = 20;
    const max = Math.max(1, ...months.flatMap((m) => [m.spend, m.income]));
    const slot = (W - PAD * 2) / months.length;
    const bw = Math.min(16, slot / 2 - 3);
    const y = (v: number) => H - BOTTOM - (v / max) * (H - BOTTOM - 16);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Income vs spending by month">
        {months.map((m, i) => {
          const cx = PAD + slot * i + slot / 2;
          const last = i === months.length - 1;
          return (
            <g key={m.ym}>
              <rect x={cx - bw - 1} width={bw} y={y(m.income)} height={Math.max(0, H - BOTTOM - y(m.income))} rx="3" fill={INCOME}>
                <title>{shortMonth(m.ym)} income: {money(m.income)}</title>
              </rect>
              <rect x={cx + 1} width={bw} y={y(m.spend)} height={Math.max(0, H - BOTTOM - y(m.spend))} rx="3" fill={SPEND}>
                <title>{shortMonth(m.ym)} spending: {money(m.spend)}</title>
              </rect>
              {last && m.spend > 0 && <text x={cx + 1 + bw / 2} y={y(m.spend) - 3} textAnchor="middle" fontSize="8" fill="#52514e">{compact(m.spend)}</text>}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="9" fill={last ? "#0b0b0b" : "#8a8a86"}>{shortMonth(m.ym)}</text>
            </g>
          );
        })}
        <line x1={PAD} x2={W - PAD} y1={H - BOTTOM} y2={H - BOTTOM} stroke="#d4d4d4" strokeWidth="1" />
      </svg>
    );
  }
}

function Tile({ label, value, sub, tone, amount }: { label: string; value: string; sub?: string; tone?: string; amount?: boolean }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`truncate text-lg font-semibold ${tone ?? ""}`}>{amount ? <Amount>{value}</Amount> : value}</p>
      {sub && <p className="text-xs text-neutral-500"><Amount>{sub}</Amount></p>}
    </div>
  );
}

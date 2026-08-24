// Pure money logic — no DB, no framework, easy to test.

// Quick-add stores spend as negative, income as positive.
export function signedAmount(kind: string, raw: number): number {
  const a = Math.abs(raw);
  return kind === "income" ? a : -a;
}

// Evaluate a simple money expression ("12+7.5-3", "45/2") -> positive 2dp
// number, or NaN if it isn't clean arithmetic. Hand-rolled recursive-descent
// parser (+ - * / parentheses decimals only) — no eval/Function, so nothing
// but arithmetic can ever run. × and ÷ accepted as aliases.
export function evalAmountExpr(raw: string): number {
  const s = raw.replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "").replace(/\s+/g, "");
  if (!s) return NaN;
  let i = 0;
  const peek = () => s[i];
  const fail = { failed: false };

  function expr(): number {          // term (('+'|'-') term)*
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  function term(): number {          // factor (('*'|'/') factor)*
    let v = factor();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = factor();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function factor(): number {        // '-' factor | '(' expr ')' | number
    if (peek() === "-") { i++; return -factor(); }
    if (peek() === "(") {
      i++;
      const v = expr();
      if (peek() !== ")") { fail.failed = true; return NaN; }
      i++;
      return v;
    }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (!m) { fail.failed = true; return NaN; }
    i += m[0].length;
    return Number(m[0]);
  }

  const v = expr();
  if (fail.failed || i !== s.length || !isFinite(v)) return NaN;
  return Math.round(Math.abs(v) * 100) / 100;
}

export type TxRow = { amount: number | string; occurred_on: string; category?: string | null };

// Transfers move money between your own accounts — never spend or income.
export const isTransfer = (r: TxRow) => r.category === "Transfer";

// Derive this-month totals AND 90-day avg spend from ONE transaction scan.
// rows: last ~90 days. firstOfMonth: "YYYY-MM-DD". Transfers excluded.
export function reduceTxStats(rows: TxRow[], firstOfMonth: string) {
  let mSpend = 0, mIncome = 0, spend90 = 0;
  for (const r of rows) {
    if (isTransfer(r)) continue;
    const a = Number(r.amount);
    if (r.occurred_on >= firstOfMonth) {
      if (a < 0) mSpend += -a; else mIncome += a;
    }
    if (a < 0) spend90 += -a;
  }
  return {
    month: { spend: mSpend, income: mIncome, net: mIncome - mSpend },
    avgSpendRaw: spend90 / 3, // 90 days ≈ 3 months
    hasData: rows.length > 0,
  };
}

// Analytics aggregates for the stats page. rows: ~6 months of transactions.
// `today` passed in (not read from the clock) so this stays pure and testable.
export function aggregateAnalytics(rows: TxRow[], today: string, monthsBack = 6) {
  // month keys, oldest -> newest, ending at today's month
  const [y0, m0] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const months: { ym: string; spend: number; income: number }[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y0, m0 - 1 - i, 1));
    months.push({ ym: d.toISOString().slice(0, 7), spend: 0, income: 0 });
  }
  const byYm = new Map(months.map((m) => [m.ym, m]));
  const thisYm = today.slice(0, 7);
  const catTotals = new Map<string, number>();

  for (const r of rows) {
    if (isTransfer(r)) continue;
    const a = Number(r.amount);
    const m = byYm.get(r.occurred_on.slice(0, 7));
    if (m) { if (a < 0) m.spend += -a; else m.income += a; }
    if (a < 0 && r.occurred_on.slice(0, 7) === thisYm) {
      const c = r.category || "Uncategorized";
      catTotals.set(c, (catTotals.get(c) ?? 0) + -a);
    }
  }
  const categories = [...catTotals.entries()]
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
  return { months, categories };
}

export type BreakdownRow = {
  amount: number | string; occurred_on: string;
  category?: string | null; note?: string | null; accountName?: string | null;
};

// Detailed single-month breakdown for the Stats page. rows are already scoped
// to `ym` (YYYY-MM). Transfers excluded. Pure + tested.
export function monthBreakdown(rows: BreakdownRow[], ym: string) {
  const days = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  const daily = Array.from({ length: days }, (_, i) => ({ day: i + 1, spend: 0 }));
  const cat = new Map<string, { total: number; count: number }>();
  const acct = new Map<string, { spend: number; income: number }>();
  const merch = new Map<string, { total: number; count: number }>();
  let totalSpend = 0, totalIncome = 0, salaryIncome = 0;

  for (const r of rows) {
    if (isTransfer(r as TxRow)) continue;
    const a = Number(r.amount);
    const acctName = r.accountName || "—";
    const ac = acct.get(acctName) || { spend: 0, income: 0 };
    if (a < 0) {
      const s = -a;
      totalSpend += s;
      const d = Number(r.occurred_on.slice(8, 10));
      if (d >= 1 && d <= days) daily[d - 1].spend += s;
      const c = r.category || "Uncategorized";
      const cc = cat.get(c) || { total: 0, count: 0 }; cc.total += s; cc.count++; cat.set(c, cc);
      const mName = (r.note || r.category || "Other").trim();
      const mm = merch.get(mName) || { total: 0, count: 0 }; mm.total += s; mm.count++; merch.set(mName, mm);
      ac.spend += s;
    } else if (a > 0) {
      totalIncome += a;
      if ((r.category || "").toLowerCase() === "salary") salaryIncome += a;
      ac.income += a;
    }
    acct.set(acctName, ac);
  }

  const categories = [...cat.entries()]
    .map(([category, v]) => ({ category, total: v.total, count: v.count, pct: totalSpend ? (v.total / totalSpend) * 100 : 0 }))
    .sort((a, b) => b.total - a.total);
  const accounts = [...acct.entries()]
    .map(([name, v]) => ({ name, spend: v.spend, income: v.income }))
    .sort((a, b) => b.spend - a.spend);
  const topMerchants = [...merch.entries()]
    .map(([name, v]) => ({ name, total: v.total, count: v.count }))
    .sort((a, b) => b.total - a.total).slice(0, 8);
  return {
    totalSpend, totalIncome, net: totalIncome - totalSpend,
    daily, categories, accounts, topMerchants,
    income: { salary: salaryIncome, other: totalIncome - salaryIncome },
  };
}

export type TngItem = {
  amount: number;                 // always positive; kind carries direction
  kind: "spend" | "income";
  merchant: string | null;
  date: string | null;            // YYYY-MM-DD
  time: string | null;            // HH:MM
};

// Parse Gemini's JSON-array reply for a TnG history screenshot. Pure + tested.
export function parseTngReply(text: string): TngItem[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr: unknown;
  try { arr = JSON.parse(m[0]); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out: TngItem[] = [];
  for (const raw of arr) {
    const it = raw as Record<string, unknown>;
    const amt = Number(it.amount);
    if (!isFinite(amt) || amt === 0) continue;
    const kind: "spend" | "income" =
      amt < 0 ? "spend" : it.kind === "income" ? "income" : it.kind === "spend" ? "spend" : "income";
    const date = typeof it.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : null;
    const timeStr = typeof it.time === "string" && /^\d{2}:\d{2}/.test(it.time) ? it.time.slice(0, 5) : null;
    out.push({
      amount: Math.abs(amt),
      kind,
      merchant: typeof it.merchant === "string" && it.merchant.trim() ? it.merchant.trim() : null,
      date,
      time: timeStr,
    });
  }
  return out;
}

// Strict dedup key: same absolute amount + same day + same time.
export function tngKey(amount: number, date: string | null, time: string | null): string {
  return `${Math.abs(Number(amount)).toFixed(2)}|${date ?? ""}|${(time ?? "").slice(0, 5)}`;
}

// Loose dedup key: same absolute amount + same day (no time). Used to catch
// transactions logged manually WITHOUT a time before a TnG import adds the time.
export function dateAmtKey(amount: number, date: string | null): string {
  return `${Math.abs(Number(amount)).toFixed(2)}|${date ?? ""}`;
}

// The Plan brain's rule: buffer = months × avg spend; anything above it is surplus.
export function planMath(emergencyFund: number, avgSpend: number, bufferMonths: number) {
  const target = bufferMonths * avgSpend;
  const safe = emergencyFund >= target;
  return {
    target,
    safe,
    surplus: safe ? emergencyFund - target : 0,
    toGo: safe ? 0 : target - emergencyFund,
  };
}

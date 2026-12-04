"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { scanTngHistory } from "@/lib/tng";
import { getExistingTxKeys } from "@/lib/data";
import { tngKey, dateAmtKey, type TngItem } from "@/lib/money";

export type ScannedItem = TngItem & { isDup: boolean };

// OCR a transaction-history screenshot (any app), then flag rows that already exist (dedup).
export async function scanTng(form: FormData): Promise<{ items: ScannedItem[] } | { error: string }> {
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "No image received." };
  if (file.size > 4 * 1024 * 1024) return { error: "Image too large (max 4MB)." };
  const res = await scanTngHistory(await file.arrayBuffer(), file.type || "image/jpeg");
  if ("error" in res) return res;
  if (res.length === 0) return { error: "Couldn't read any transactions — try a clearer, less zoomed screenshot." };
  const { exact, loose } = await getExistingTxKeys(res.map((i) => i.date).filter(Boolean) as string[]);
  const isDup = (i: TngItem) => exact.has(tngKey(i.amount, i.date, i.time)) || loose.has(dateAmtKey(i.amount, i.date));
  return { items: res.map((i) => ({ ...i, isDup: isDup(i) })) };
}

// Import the selected rows as transactions (with a fresh dedup pass).
export async function importTng(form: FormData): Promise<{ imported: number; skipped: number } | { error: string }> {
  const accountId = (form.get("accountId") ?? "").toString() || null;
  let items: (TngItem & { category?: string | null })[];
  try { items = JSON.parse((form.get("items") ?? "[]").toString()); } catch { return { error: "Bad data." }; }
  if (!Array.isArray(items) || items.length === 0) return { error: "Nothing selected." };

  const supabase = db();
  const { exact, loose } = await getExistingTxKeys(items.map((i) => i.date).filter(Boolean) as string[]);
  const today = new Date().toISOString().slice(0, 10);
  const rows: Record<string, unknown>[] = [];
  let imported = 0, skipped = 0, delta = 0;

  for (const it of items) {
    const k = tngKey(it.amount, it.date, it.time);
    if (exact.has(k) || loose.has(dateAmtKey(it.amount, it.date))) { skipped++; continue; }
    exact.add(k); // within-batch exact dedup (don't touch loose — allow same-day repeats)
    const amt = it.kind === "income" ? Math.abs(it.amount) : -Math.abs(it.amount);
    rows.push({
      amount: amt, account_id: accountId,
      category: it.category?.trim() ? it.category.trim() : null,
      note: it.merchant || "Imported", life_area: "money", source: "import",
      occurred_on: it.date || today, occurred_time: it.time || null,
    });
    delta += amt; imported++;
  }

  if (rows.length) {
    await supabase.from("transactions").insert(rows);
    if (accountId && delta !== 0) {
      const { data: acc } = await supabase.from("accounts").select("balance").eq("id", accountId).single();
      if (acc) await supabase.from("accounts").update({ balance: Number(acc.balance) + delta }).eq("id", accountId);
    }
  }
  revalidatePath("/"); revalidatePath("/accounts"); revalidatePath("/stats");
  return { imported, skipped };
}

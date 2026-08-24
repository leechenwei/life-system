"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { compressImage } from "../compress";
import { scanTng, importTng, type ScannedItem } from "./actions";
import { money } from "@/lib/data";

type Row = ScannedItem & { checked: boolean; category: string };
type Acct = { id: string; name: string; type: string };

export default function TngImport({ accounts, categories }: { accounts: Acct[]; categories: string[] }) {
  // default account: first ewallet, else first account
  const defaultAcct = accounts.find((a) => a.type === "ewallet")?.id ?? accounts[0]?.id ?? "";
  const [accountId, setAccountId] = useState(defaultAcct);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const router = useRouter();

  async function onPick(file: File | undefined) {
    if (!file) return;
    setBusy(true); setMsg("Reading screenshot…"); setDone(null);
    const small = await compressImage(file);
    const fd = new FormData();
    fd.set("image", small);
    const r = await scanTng(fd);
    setBusy(false);
    if ("error" in r) { setMsg(r.error); return; }
    setMsg(null);
    setRows(r.items.map((i) => ({ ...i, checked: !i.isDup, category: "" })));
  }

  const selected = (rows ?? []).filter((r) => r.checked);

  async function doImport() {
    if (!selected.length) return;
    setBusy(true); setMsg(null);
    const fd = new FormData();
    fd.set("accountId", accountId);
    fd.set("items", JSON.stringify(selected.map((r) => ({
      amount: r.amount, kind: r.kind, merchant: r.merchant, date: r.date, time: r.time, category: r.category,
    }))));
    const res = await importTng(fd);
    setBusy(false);
    if ("error" in res) { setMsg(res.error); return; }
    setDone(`Imported ${res.imported}${res.skipped ? `, skipped ${res.skipped} duplicate${res.skipped > 1 ? "s" : ""}` : ""}.`);
    setRows(null);
  }

  function patch(idx: number, p: Partial<Row>) {
    setRows((rs) => rs!.map((r, i) => (i === idx ? { ...r, ...p } : r)));
  }

  const dupCount = (rows ?? []).filter((r) => r.isDup).length;

  return (
    <div className="flex flex-col gap-3">
      <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="rounded-xl border p-3 text-sm">
        <option value="">— which account? (usually TnG eWallet) —</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.type})</option>)}
      </select>

      {!rows && (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-neutral-400 p-6 text-sm text-neutral-600 active:scale-[0.99]">
          {busy ? (
            <><span className="h-5 w-5 animate-spin rounded-full border-2 border-neutral-400 border-t-transparent" /> Reading…</>
          ) : (
            <><span className="text-2xl">📷</span> Upload TnG history screenshot</>
          )}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
        </label>
      )}

      {msg && <p className="text-sm text-neutral-500">{msg}</p>}
      {done && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800">
          ✓ {done} <button onClick={() => router.push("/")} className="ml-1 underline">Go home</button>
        </div>
      )}

      {rows && (
        <>
          <p className="text-xs text-neutral-500">
            {rows.length} found{dupCount ? `, ${dupCount} already imported (unticked)` : ""}. Tick what to add, set categories, then import.
          </p>
          <div className="flex flex-col gap-1.5">
            {rows.map((r, i) => (
              <div key={i} className={`rounded-xl border p-2.5 ${r.checked ? "bg-white" : "bg-neutral-50 opacity-70"}`}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={r.checked} onChange={(e) => patch(i, { checked: e.target.checked })} className="mt-1" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{r.merchant || "(no name)"}</span>
                      <span className={`text-sm font-semibold ${r.kind === "income" ? "text-green-600" : "text-red-600"}`}>
                        {r.kind === "income" ? "+" : "−"}{money(r.amount)}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500">
                      {r.date || "no date"}{r.time ? ` · ${r.time}` : ""}
                      {r.isDup && <span className="ml-1 rounded bg-neutral-200 px-1 text-[10px] text-neutral-600">duplicate</span>}
                    </p>
                  </div>
                </label>
                {r.checked && r.kind === "spend" && (
                  <input
                    list="tng-cats" value={r.category} placeholder="category (optional)"
                    onChange={(e) => patch(i, { category: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border p-1.5 text-xs"
                  />
                )}
              </div>
            ))}
          </div>
          <datalist id="tng-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>

          <div className="sticky bottom-24 flex gap-2">
            <button onClick={() => setRows(null)} className="rounded-xl border p-3 text-sm">Cancel</button>
            <button
              onClick={doImport} disabled={busy || !selected.length || !accountId}
              className="flex-1 rounded-xl bg-black p-3 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy ? "Importing…" : `Import ${selected.length} selected`}
            </button>
          </div>
          {!accountId && <p className="text-xs text-red-500">Pick an account first.</p>}
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { getAccounts, getUsedCategories } from "@/lib/data";
import { addTransaction } from "../actions";
import { redirect } from "next/navigation";
import AddForm from "./add-form";

export const dynamic = "force-dynamic";

export default async function AddPage() {
  const [accounts, usedCategories] = await Promise.all([getAccounts(), getUsedCategories()]);

  async function submit(form: FormData) {
    "use server";
    await addTransaction(form);
    redirect("/");
  }

  return (
    <main className="flex flex-col gap-4 p-4">
      <h1 className="pt-2 text-xl font-semibold">Add transaction</h1>
      <Link href="/import" className="flex items-center justify-between rounded-xl border border-dashed border-neutral-400 bg-white p-3 text-sm">
        <span>📷 <b>Import from history screenshot</b><span className="block text-xs text-neutral-500">Screenshot → auto-read many at once</span></span>
        <span className="text-neutral-400">→</span>
      </Link>
      <AddForm
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
        usedCategories={usedCategories}
        action={submit}
      />
    </main>
  );
}

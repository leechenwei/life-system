import { getAccounts, getUsedCategories } from "@/lib/data";
import TngImport from "./tng-import";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const [accounts, categories] = await Promise.all([getAccounts(), getUsedCategories()]);
  return (
    <main className="flex flex-col gap-4 p-4">
      <div>
        <h1 className="pt-2 text-xl font-semibold">Import from transaction history</h1>
        <p className="text-sm text-neutral-500">
          Screenshot the history list from any app (TnG, bank, card, Grab…), upload it, tick what to add.
          Already-imported rows are detected and skipped.
        </p>
      </div>
      <TngImport
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
        categories={categories}
      />
    </main>
  );
}

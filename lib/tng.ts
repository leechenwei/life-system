// Read ANY transaction-history screenshot (TnG, bank app, card, Grab, Shopee, …) into rows.
// ponytail: file/function keep the "tng" name — it was the first source; rename if it ever confuses.
import { visionGenerate } from "./gemini";
import { parseTngReply, type TngItem } from "./money";

const prompt = (today: string) => `This is a screenshot of a transaction history list from any app
(e-wallet, bank app, credit card, Grab, Shopee, etc). Today is ${today}.
Extract EVERY individual transaction row into a JSON array, nothing else.
Each element: {"amount": <number, NEGATIVE for money out/payment/spending/debit/DR, POSITIVE
for money in/reload/received/refund/cashback/credit/CR>, "merchant": "<payee or description>",
"date": "<YYYY-MM-DD>", "time": "<HH:MM 24-hour or null>"}.
Rules:
- Use the date shown for each row (a date header applies to the rows under it). If the
  year is not shown, use the most recent year that does not put the date after today.
  If a row's date is genuinely unknown, use null.
- amount is the ringgit value; keep the sign as above. Ignore running/available balance
  columns, totals, summaries, ads, and pending/failed rows.
- Return ONLY the JSON array, no markdown, no commentary. Return [] if there are no transactions.`;

export async function scanTngHistory(bytes: ArrayBuffer, mimeType: string): Promise<TngItem[] | { error: string }> {
  const r = await visionGenerate([
    { text: prompt(new Date().toISOString().slice(0, 10)) },
    { inline_data: { mime_type: mimeType, data: Buffer.from(bytes).toString("base64") } },
  ]);
  if ("error" in r) return { error: r.error };
  return parseTngReply(r.text);
}

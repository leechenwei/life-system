import { visionGenerate } from "./gemini";
import { parseTngReply, type TngItem } from "./money";

const PROMPT = `This is a screenshot of a Touch 'n Go eWallet transaction history (a list of
many transactions). Extract EVERY transaction row into a JSON array, nothing else.
Each element: {"amount": <number, NEGATIVE for money out/payment/spending, POSITIVE
for money in/reload/received/refund/cashback>, "merchant": "<payee or description>",
"date": "<YYYY-MM-DD>", "time": "<HH:MM 24-hour>"}.
Rules:
- Use the date shown for each row (a date header applies to the rows under it). If a
  row's date is genuinely unknown, use null.
- amount is the ringgit value; keep the sign as above. Ignore the running balance.
- Return ONLY the JSON array, no markdown, no commentary.`;

export async function scanTngHistory(bytes: ArrayBuffer, mimeType: string): Promise<TngItem[] | { error: string }> {
  const r = await visionGenerate([
    { text: PROMPT },
    { inline_data: { mime_type: mimeType, data: Buffer.from(bytes).toString("base64") } },
  ]);
  if ("error" in r) return { error: r.error };
  return parseTngReply(r.text);
}

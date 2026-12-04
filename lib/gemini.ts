// Gemini vision/text helper shared by Advisor, receipt scan, history import.
// Needs GEMINI_API_KEY. Tries each model in order; moves on only on 429 (quota) / 404 (gone).

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
type Result = { text: string } | { error: string };

const GEMINI_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-2.5-flash",
  "gemini-flash-latest",
  "gemini-2.0-flash",
].filter(Boolean) as string[];

export async function visionGenerate(parts: Part[]): Promise<Result> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { error: "No AI configured — set GEMINI_API_KEY." };
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts }] }), cache: "no-store" },
    );
    if (res.ok) {
      const data = await res.json();
      // Gemini 2.5 can split one answer across several parts (e.g. `{"` + rest) — join them, skip thoughts.
      const parts = (data?.candidates?.[0]?.content?.parts ?? []) as { text?: string; thought?: boolean }[];
      const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join("");
      if (text) return { text: text.trim() };
      lastStatus = 200;
      continue;
    }
    lastStatus = res.status;
    if (res.status !== 429 && res.status !== 404) break;
  }
  return { error: `AI request failed (${lastStatus}) on all Gemini models. Check GEMINI_API_KEY quota.` };
}

// Back-compat alias for existing callers.
export const geminiGenerate = visionGenerate;

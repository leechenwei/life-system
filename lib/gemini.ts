// Provider-agnostic vision/text helper shared by Advisor, receipt scan, TnG import.
//
// Two backends, chosen by env:
//   1. OpenAI-compatible (BytePlus/Doubao, Alibaba Qwen-VL, OpenAI, …) when
//      VISION_BASE_URL + VISION_API_KEY are set. Just set 3 Vercel env vars to
//      switch provider — no code change:
//        VISION_BASE_URL  e.g. https://ark.ap-southeast.bytepluses.com/api/v3
//        VISION_API_KEY   your provider key
//        VISION_MODEL     the vision model id from that provider's console
//   2. Gemini native REST (default) when GEMINI_API_KEY is set.

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
type Result = { text: string } | { error: string };

// Baked BytePlus (ModelArk) defaults so the only env var needed to switch is
// VISION_API_KEY. Override either with VISION_BASE_URL / VISION_MODEL if desired.
const BYTEPLUS_BASE_URL = "https://ark.ap-southeast.bytepluses.com/api/v3";
const BYTEPLUS_VISION_MODEL = "seed-1-6-250915"; // ByteDance Seed 1.6 (multimodal)

const GEMINI_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-2.5-flash",
  "gemini-flash-latest",
  "gemini-2.0-flash",
].filter(Boolean) as string[];

async function openAICompatible(parts: Part[]): Promise<Result> {
  const base = (process.env.VISION_BASE_URL || BYTEPLUS_BASE_URL).replace(/\/$/, "");
  const key = process.env.VISION_API_KEY!;
  const model = process.env.VISION_MODEL || BYTEPLUS_VISION_MODEL;
  if (!model || model === "PASTE_MODEL_ID_HERE") {
    return { error: "Vision model id not set — bake it into lib/gemini.ts or set VISION_MODEL." };
  }

  const content = parts.map((p) =>
    "text" in p
      ? { type: "text", text: p.text }
      : { type: "image_url", image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } },
  );
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: "user", content }] }),
    cache: "no-store",
  });
  if (!res.ok) {
    return { error: `AI request failed (${res.status}) from ${base}. Check VISION_API_KEY / VISION_MODEL / quota.` };
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === "string" && text.trim() ? { text: text.trim() } : { error: "Empty AI response." };
}

async function gemini(parts: Part[]): Promise<Result> {
  const key = process.env.GEMINI_API_KEY!;
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts }] }), cache: "no-store" },
    );
    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return { text: text.trim() };
      lastStatus = 200;
      continue;
    }
    lastStatus = res.status;
    if (res.status !== 429 && res.status !== 404) break;
  }
  return { error: `AI request failed (${lastStatus}) on all Gemini models. Check GEMINI_API_KEY quota.` };
}

export async function visionGenerate(parts: Part[]): Promise<Result> {
  // VISION_API_KEY alone switches to BytePlus (base URL + model baked above).
  if (process.env.VISION_API_KEY) return openAICompatible(parts);
  if (process.env.GEMINI_API_KEY) return gemini(parts);
  return { error: "No AI configured — set VISION_API_KEY (BytePlus) or GEMINI_API_KEY." };
}

// Back-compat alias for existing callers.
export const geminiGenerate = visionGenerate;

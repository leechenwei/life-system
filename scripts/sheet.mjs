// Local Google Sheets access via service account. No dependencies.
//   node scripts/sheet.mjs tabs
//   node scripts/sheet.mjs read  "Accounts!A1:D50"
//   node scripts/sheet.mjs write "Notes!A1" '[["hello","world"]]'
// Key: ~/.config/life-system/sa.json (or SA_KEY). Sheet: SHEET_ID env or the default below.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const SHEET = process.env.SHEET_ID || "1EtOB1OZSe2uFubOg_Cl4EM661fbtwKOBx1oroKIakUc";
const key = JSON.parse(readFileSync(process.env.SA_KEY || `${homedir()}/.config/life-system/sa.json`, "utf8"));

async function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: key.client_email, scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: key.token_uri, iat: now, exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const res = await fetch(key.token_uri, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error(`token: ${JSON.stringify(j)}`);
  return j.access_token;
}

async function api(path, init = {}) {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET}${path}`, {
    ...init, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(j.error ?? j)}`);
  return j;
}

const [cmd, range, data] = process.argv.slice(2);
const enc = encodeURIComponent;
if (cmd === "tabs") {
  const j = await api("?fields=properties.title,sheets.properties(title,gridProperties)");
  console.log(j.properties.title);
  for (const s of j.sheets) console.log(`- ${s.properties.title} (${s.properties.gridProperties.rowCount}x${s.properties.gridProperties.columnCount})`);
} else if (cmd === "read" && range) {
  for (const row of (await api(`/values/${enc(range)}`)).values ?? []) console.log(row.join("\t"));
} else if (cmd === "write" && range && data) {
  const j = await api(`/values/${enc(range)}?valueInputOption=USER_ENTERED`, { method: "PUT", body: JSON.stringify({ values: JSON.parse(data) }) });
  console.log(`updated ${j.updatedCells} cells in ${j.updatedRange}`);
} else {
  console.error('usage: tabs | read "<range>" | write "<range>" \'<json rows>\'');
  process.exit(1);
}

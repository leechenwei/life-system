// Life System -> Google Sheet sync. Paste into the sheet: Extensions > Apps Script.
// Setup once: Project Settings > Script properties: APP_URL (https://<your-app>.vercel.app)
// and SNAPSHOT_TOKEN (same value as the Vercel env var). Then run installTrigger() once.
// The token lives in Script properties, never in a cell, so sharing the sheet never leaks it.

function sync() {
  const p = PropertiesService.getScriptProperties();
  const res = UrlFetchApp.fetch(p.getProperty("APP_URL").replace(/\/$/, "") + "/api/snapshot", {
    headers: { Authorization: "Bearer " + p.getProperty("SNAPSHOT_TOKEN") },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error("Snapshot failed: HTTP " + res.getResponseCode());
  const d = JSON.parse(res.getContentText());

  const total = d.accounts.reduce((s, a) => s + Number(a.balance), 0);
  write("Summary", [
    ["Field", "Value"],
    ["Last synced", d.generated_at],
    ["Net worth (all accounts, MYR)", total],
    ["Emergency fund (savings accounts)", d.plan.emergencyFund],
    ["Emergency target (" + d.plan.bufferMonths + " months)", d.plan.target],
    ["Avg monthly spend (90 days)", d.plan.avgSpend],
    ["About me", d.about_me || ""],
    ["Note", "Transactions are incomplete: balances are sometimes updated directly. Trust balances over transaction sums."],
  ]);
  write("Accounts", [["Name", "Type", "Balance", "Currency"]].concat(
    d.accounts.map((a) => [a.name, a.type, Number(a.balance), a.currency])));
  write("Goals", [["Name", "Target", "Saved", "Target date"]].concat(
    d.goals.map((g) => [g.name, Number(g.target_amount), Number(g.saved_amount), g.target_date || ""])));
  write("Recent", [["Date", "Amount", "Category", "Note", "Account"]].concat(
    d.recent.map((t) => [t.occurred_on, Number(t.amount), t.category || "", t.note || "", t.accounts ? t.accounts.name : ""])));
}

function write(name, rows) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sh.setFrozenRows(1);
}

// Run once by hand: syncs now, then every 15 minutes (Apps Script's finest useful interval).
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sync").timeBased().everyMinutes(15).create();
  sync();
}

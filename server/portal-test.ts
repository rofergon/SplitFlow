// Exercise the signed WooCommerce bridge and the partner API without
// making payments, changing shop settings or revealing any bearer links.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import type { Report } from "../app/report";
import "dotenv/config";
const base = (process.env.ORIGIN || "http://localhost:3000") + "/api/portal/";
const response = execFileSync(
  "docker",
  [
    "compose",
    "run",
    "--rm",
    "cli",
    "php",
    "-d",
    "memory_limit=512M",
    "/usr/local/bin/wp",
    "eval-file",
    "wp-content/plugins/splitflow/test.php",
    "portal",
  ],
  { encoding: "utf8" },
);
const session = response.match(/session ([a-f0-9]{64})/)?.[1];
assert(
  session,
  "WooCommerce could not obtain an authenticated dashboard session.",
);
const call = (path: string, key: string, body?: object) =>
  fetch(base + path, {
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
  });
assert.equal((await call("report", "")).status, 403);
const result = await call("report", session);
assert.equal(result.status, 200);
const report: Report = await result.json();
assert(report.shop && !report.account);
const account = report.orders.find((o) => o.payouts.length > 1)?.payouts[0]
  .account;
if (account) {
  const r = await call("invite", session, { account });
  assert.equal(r.status, 200);
  const token = new URL((await r.json()).url).hash.slice(1);
  const other = await call("report", token);
  assert.equal(other.status, 200);
  const limited: Report = await other.json();
  assert.equal(limited.account, account);
  assert(!limited.shop && !limited.store && limited.orders.length);
  for (const o of limited.orders) {
    assert(!("ref" in o) && !("total" in o) && !("items" in o));
    assert(o.payouts.length === 1 && o.payouts[0].account === account);
  }
  assert.equal((await call("invite", token, { account })).status, 403);
  assert.equal((await call("logout", token, {})).status, 200);
  assert.equal((await call("report", token)).status, 403);
  console.log("Partner data isolation, permissions and logout passed.");
}
assert.equal((await call("logout", session, {})).status, 200);
assert.equal((await call("report", session)).status, 403);
console.log("WooCommerce dashboard login and logout passed.");

import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { sql, signed } from "./db";
import { keys, op, send, sleep } from "./chain";

function woo(...args: string[]) {
  return execFileSync(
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
      ...args,
    ],
    { encoding: "utf8" },
  );
}

try {
  const match = woo().match(/Woo #(\d+) ([0-9a-f]{32})/);
  assert(match, "WooCommerce did not return a test order.");
  const [, number, id] = match;
  const [order] =
    await sql`select id from orders where id=${id} and woo=${number} and status='Open'`;
  assert(order, "Expected an open order for the new WooCommerce purchase.");
  const buyer = keys()[5];
  const { hash } = await send(buyer, [op("pay", id, buyer.publicKey())]);
  console.log("Paid Woo #" + number, hash);

  // Wait for the actual worker delivery before testing duplicate notifications.
  for (let i = 0; i < 45; i++) {
    const [delivered] = await sql`select 1 from chain_events
      where id=${id} and hash=${hash} and kind='Paid'
      and not exists (select 1 from outbox where hash=${hash})`;
    if (delivered) break;
    if (i === 44)
      throw Error("Webhook delivery timed out. Check the worker logs.");
    await sleep(2000);
  }
  const body = JSON.stringify({ id, woo: number });
  const headers = signed(body);
  for (const expected of [200, 403]) {
    const response = await fetch(process.env.WEBHOOK!, {
      method: "POST",
      body,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, expected);
    if (expected === 200) assert.equal(await response.text(), "ok");
  }
  console.log(woo("verify", number, hash).trim());
  if (process.env.TIMED_CONTRACT && process.argv.includes("--partial")) {
    console.log(woo("partial", number, hash).trim());
    for (let i = 0; i < 35; i++) {
      const [ok] =
        await sql`select 1 from orders where id=${id} and refunded=50000000 and not exists(select 1 from outbox where id=${id})`;
      if (ok) break;
      if (i === 34) throw Error("Partial refund event or notification missing");
      await sleep(2000);
    }
  }
  console.log(
    "Duplicate registration and delivery passed. Replayed signature rejected.",
  );
} finally {
  await sql.end();
}

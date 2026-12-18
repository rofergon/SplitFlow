import { sql, signed } from "./db";
import { keys, op, send, sleep } from "./chain";
import assert from "node:assert/strict";
const [o] =
  await sql`select * from orders where woo is not null and status='Open' order by created desc`;
assert(o);
const buyer = keys()[5];
console.log(o.woo, await send(buyer, [op("pay", o.id, buyer.publicKey())]));
await sleep(16000);
const body = JSON.stringify({ id: o.id, woo: o.woo });
const headers = signed(body);
for (const expected of [200, 403]) {
  const r = await fetch(process.env.WEBHOOK!, {
    method: "POST",
    body,
    headers,
  });
  console.log(r.status, (await r.text()).slice(0, 100));
  assert.equal(r.status, expected);
}
await sql.end();

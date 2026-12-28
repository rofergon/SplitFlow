// Integration check with real Testnet tokens. Run without concurrent sales.
import { splitFlow } from "../sdk";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { activeContract, keys, op, send, sleep, read, asset } from "./chain";
import { Horizon } from "@stellar/stellar-sdk";
const base = process.env.ORIGIN || "http://localhost:3000";
const sdk = splitFlow(base, process.env.HMAC_KEY!);
const [shop, artist, work, , , buyer] = keys();
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
async function balances() {
  return Promise.all(
    [buyer, work, artist, shop].map(async (k) => {
      const line = (await horizon.loadAccount(k.publicKey())).balances.find(
        (x) =>
          "asset_issuer" in x &&
          x.asset_code === "USDC" &&
          x.asset_issuer === asset().getIssuer(),
      );
      return BigInt(line!.balance.replace(".", ""));
    }),
  );
}
assert(
  process.env.TIMED_CONTRACT && activeContract === process.env.TIMED_CONTRACT,
);
const ref = "v3-" + randomBytes(8).toString("hex");
const before = await balances();
const create = () =>
  sdk.create(
    ref,
    [
      {
        product: "Horizon",
        quantity: 2,
        cents: 2000,
        rules: [
          {
            name: "Workshop",
            account: work.publicKey(),
            kind: "fixed",
            value: 400,
            from: 2,
            tier: 300,
          },
          {
            name: "Illustrator",
            account: artist.publicKey(),
            kind: "bps",
            value: 1000,
          },
        ],
      },
    ],
    { hold: 86400, delivery: true },
  );
const order = await create();
assert.equal((await create()).id, order.id);
const id = order.id;
console.log("Created", id);
const pay = await send(buyer, [op("pay", id, buyer.publicKey())]);
console.log("Paid", pay.hash);
const first = await sdk.status(id);
assert.equal(first.status, "Paid");
assert.equal((await sdk.refund(id, 500)).refunded, "50000000");
assert.equal((await sdk.refund(id, 500)).refunded, "50000000");
const confirmed = await sdk.delivered(id);
assert(confirmed.release < first.release);
console.log("Cumulative refund and delivery confirmed", confirmed.release);
const receipt = await fetch(base + "/api/orders/" + id, {
  headers: { Authorization: "Bearer " + new URL(order.url).hash.split(".")[1] },
}).then((r) => r.json());
const headers = { Authorization: "Bearer " + receipt.receipt };
assert.equal(
  (await fetch(base + "/api/orders/" + id, { headers })).status,
  200,
);
assert.equal(
  (
    await fetch(base + "/api/orders/" + id, {
      headers,
      method: "POST",
      body: JSON.stringify({ action: "refund" }),
    })
  ).status,
  403,
);
for (let i = 0; i < 55; i++) {
  const status = await sdk.status(id);
  if (
    status.status === "Settled" &&
    status.events.some((e) => e.kind === "Settled")
  ) {
    console.log("Events", status.events);
    assert.deepEqual(
      status.events.map((e) => e.kind),
      ["Open", "Paid", "Partial", "Delivered", "Settled"],
    );
    break;
  }
  if (i === 54) throw Error("Settlement timeout");
  await sleep(3000);
}
assert.equal((await read(id)).state, "Settled");
await sleep(3000);
assert.deepEqual(
  (await balances()).map((v, i) => v - before[i]),
  [-150000000n, 45000000n, 15000000n, 90000000n],
);
console.log("Verified net changes in test USDC: -15, +4.50, +1.50, +9.");

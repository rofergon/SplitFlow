import { activeContract, send, op, read, keys, until, sleep, asset, client } from "./chain";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const [shop, artist, work, issuer, worker, buyer] = keys();
async function balances() {
  return Promise.all(
    [buyer, work, artist, shop].map(async (k) => {
      const r = await fetch(
        "https://horizon-testnet.stellar.org/accounts/" + k.publicKey(),
      );
      return Number(
        (await r.json()).balances.find(
          (b: any) => b.asset_issuer === issuer.publicKey(),
        ).balance,
      );
    }),
  );
}
const before = await balances();
console.log({ contract: activeContract, before });
for (const action of ["refund", "settle"]) {
  const id = randomBytes(16).toString("hex");
  console.log({ id, action });
  console.log(await send(shop, [op("create_order", id, until())]));
  const pay = () => send(buyer, [op("pay", id, buyer.publicKey())]);
  console.log(await pay());
  const o = await read(id);
  console.log(o);
  assert.equal(o.state, "Paid");
  await assert.rejects(
    pay(),
    /Error\(WasmVm|InvalidAction|Unreachable|panic|trap/i,
  );
  const finish = () =>
    send(action === "refund" ? shop : worker, [op(action, id)]);
  if (action === "settle") {
    await assert.rejects(finish(), /InvalidAction|Unreachable|panic|trap/i);
    while (Date.now() / 1000 < Number(o.release) + 7) await sleep(1000);
  }
  console.log(await finish());
  assert.equal(
    (await read(id)).state,
    action === "refund" ? "Refunded" : "Settled",
  );
  await assert.rejects(finish(), /InvalidAction|Unreachable|panic|trap/i);
  await sleep(4000);
  const after = await balances();
  console.log({ after });
  assert.deepEqual(
    after,
    before.map((v, i) => v + (action === "refund" ? 0 : [-20, 6, 2, 12][i])),
  );
}

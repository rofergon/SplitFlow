import { test } from "node:test";
import assert from "node:assert/strict";
import { scheduler, retrySeconds, holdValid } from "./schedule";
import { simulate, initial } from "../shared/demo";
import { adjusted, calculateShare, example } from "../shared/money";
import { summary, preview, csv, displayAmount } from "../app/report";
test("shop refunds have priority, while separate issuer operations can run concurrently", async () => {
  const run = scheduler();
  let release!: () => void;
  const pending = new Promise<void>((r) => {
    release = r;
  });
  const log: string[] = [];
  const first = run("shop", async () => {
    log.push("first");
    await pending;
  });
  const queued = run("shop", async () => log.push("queued"));
  const refund = run("shop", async () => log.push("refund"), true);
  await run("issuer", async () => log.push("issuer"));
  release();
  await Promise.all([first, queued, refund]);
  assert.deepEqual(log, ["first", "issuer", "refund", "queued"]);
  await assert.rejects(
    run("shop", async () => {
      throw Error("RPC");
    }),
  );
  assert.equal(await run("shop", async () => true), true);
});
test("hold and exponential backoff are bounded", () => {
  for (const value of [89, 90.1, null, "90", 2592001])
    assert(!holdValid(value, false));
  assert(holdValid(90, false) && holdValid(2592000, true));
  assert.equal(retrySeconds(0), 5);
  assert.equal(retrySeconds(20), 900);
});
test("discounted cart, volume breaks and over-allocation", () => {
  const result = simulate({ ...initial, quantity: 2, discount: 1000 })!;
  assert.deepEqual(result.shares, [120000000n, 36000000n, 204000000n]);
  const rule = { kind: "fixed" as const, value: 600, from: 2, tier: 500 };
  assert.equal(calculateShare(200000000n, 1, rule), 60000000n);
  assert.equal(calculateShare(400000000n, 2, rule), 100000000n);
  assert.equal(simulate({ ...initial, cost: 1800 }), null);
  assert.equal(simulate({ ...initial, quantity: 1.5 }), null);
});
test("net shares conserve every unit, including a complete refund", () => {
  const plan = example("s", "a", "w");
  for (const target of [0n, 1n, 11000001n, 50000000n, 199999999n, 200000000n]) {
    assert.equal(
      adjusted(plan, String(target)).reduce(
        (n, p) => n + BigInt(p.amount),
        0n,
      ) + target,
      200000000n,
    );
  }
  assert.deepEqual(
    adjusted(plan, "50000000").map((p) => p.amount),
    ["45000000", "15000000", "90000000"],
  );
});
test("report excludes open and returned orders, neutralizes spreadsheet formulas", () => {
  const report = preview(false, Date.now());
  const data = summary(report.orders, report.shop);
  assert.equal(
    displayAmount({ ...report.orders[0], refunded: "50000000" }, false),
    150000000n,
  );
  assert.equal(
    displayAmount({ ...report.orders[0], status: "Refunded" }, false),
    0n,
  );
  assert.equal(data.sales, data.merchant + data.partners);
  assert.equal(data.sales, data.held + data.settled);
  assert.equal(
    summary(
      report.orders.filter(
        (o) => o.status === "Refunded" || o.status === "Open",
      ),
      report.shop,
    ).sales,
    0n,
  );
  report.orders[0].payouts[0].name = '=SUM("A")';
  assert(csv(report.orders).includes('\'=SUM(""A"")'));
});

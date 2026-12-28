import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { allocate, canReceive } from "./allocate";
const key = () => Keypair.random().publicKey();
const shop = key(),
  issuer = key(),
  account = key(),
  artist = key();
const fixed = { account, name: "Workshop", kind: "fixed" as const, value: 600 };
const royalty = {
  account: artist,
  name: "Artist",
  kind: "bps" as const,
  value: 1250,
};
const a = { product: "Tee", quantity: 2, cents: 3750, rules: [fixed, royalty] };
const b = {
  product: "Print",
  quantity: 1,
  cents: 1001,
  rules: [{ ...fixed, value: 50 }, royalty],
};
test("discounted lines, quantity, fractional cents and shared wallets", () => {
  const plan = allocate([a, b], "475100000", shop, issuer);
  assert.deepEqual(
    plan.payouts.map((p) => p.amount),
    ["125000000", "59387500", "290712500"],
  );
  assert.deepEqual(
    plan.payouts.map((p) => p.account),
    [account, artist, shop],
  );
});
test("invalid order, over-allocation, invalid wallets and excessive provider count", () => {
  for (const line of [
    { ...a, cents: 300 },
    { ...a, quantity: 0 },
    { ...a, rules: [{ ...fixed, value: 0 }] },
    ...[issuer, shop, "G"].map((account) => ({
      ...a,
      rules: [{ ...fixed, account }],
    })),
  ]) {
    assert.throws(() =>
      allocate([line], String(line.cents * 100000), shop, issuer),
    );
  }
  assert.throws(() => allocate([a], "1", shop, issuer));
  assert.throws(() =>
    allocate(
      Array.from({ length: 10 }, () => ({
        ...a,
        rules: [{ ...fixed, account: key() }],
      })),
      "3750000000",
      shop,
      issuer,
    ),
  );
});
test("trustline authorization, issuer, balance and outstanding buy offers", () => {
  const line = {
    asset_code: "USDC",
    asset_issuer: issuer,
    is_authorized: true,
    limit: "10",
    balance: "3.5000000",
    buying_liabilities: "1",
  };
  assert(canReceive([line], issuer, "55000000"));
  assert(!canReceive([line], issuer, "55000001"));
  assert(!canReceive([line], shop, "1"));
  assert(!canReceive([{ ...line, is_authorized: false }], issuer, "1"));
});

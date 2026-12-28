export type Payout = { account: string; name: string; amount: string };
export type Plan = { total: string; payouts: Payout[]; items: string[] };
export function money(raw: string | bigint) {
  const digits = String(raw).padStart(8, "0");
  return (
    digits.slice(0, -7) +
    "." +
    digits.slice(-7).replace(/0+$/, "").padEnd(2, "0")
  );
}
// Credit the shop (always last in the plan) with any rounding remainder.
export function adjusted(plan: Plan, refunded: string): Payout[] {
  const total = BigInt(plan.total),
    net = total - BigInt(refunded);
  if (net < 0n || net > total) throw Error("Invalid refund");
  let rest = net;
  return plan.payouts.map((p, i) => {
    const share =
      i === plan.payouts.length - 1 ? rest : (BigInt(p.amount) * net) / total;
    rest -= share;
    return { ...p, amount: String(share) };
  });
}
export function calculateShare(
  line: bigint,
  quantity: number,
  rule: { kind: "fixed" | "bps"; value: number; from?: number; tier?: number },
) {
  const rate = BigInt(
    rule.from && quantity >= rule.from ? rule.tier! : rule.value,
  );
  return rule.kind === "fixed"
    ? rate * BigInt(quantity) * 100000n
    : (line * rate) / 10000n;
}
export function example(shop: string, artist: string, workshop: string): Plan {
  return {
    total: "200000000",
    items: ["1 × Horizon T-shirt"],
    payouts: [
      { account: workshop, name: "Workshop", amount: "60000000" },
      { account: artist, name: "Illustrator", amount: "20000000" },
      { account: shop, name: "Store", amount: "120000000" },
    ],
  };
}

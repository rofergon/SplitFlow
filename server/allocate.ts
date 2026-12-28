import { StrKey } from "@stellar/stellar-sdk";
import { calculateShare, type Plan, type Payout } from "../shared/money";
export type { Plan, Payout } from "../shared/money";
export type Rule = {
  account: string;
  name: string;
  kind: "fixed" | "bps";
  value: number;
  from?: number;
  tier?: number;
};
export type Line = {
  product: string;
  quantity: number;
  cents: number;
  rules: Rule[];
};
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid allocation");
}
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
export function allocate(
  lines: Line[],
  total: string,
  shop: string,
  issuer: string,
): Plan {
  check(Array.isArray(lines) && lines.length > 0 && lines.length <= 100);
  const recipients = new Map<string, Payout>();
  let gross = 0n,
    remainder = 0n;
  const items: string[] = [];
  for (const l of lines) {
    check(
      typeof l.product === "string" &&
        l.product.trim() &&
        l.product.length <= 200 &&
        positive(l.quantity) &&
        positive(l.cents) &&
        Array.isArray(l.rules) &&
        l.rules.length <= 9,
    );
    items.push(l.quantity + " × " + l.product);
    const line = BigInt(l.cents) * 100000n;
    gross += line;
    let left = line;
    for (const r of l.rules) {
      check(
        typeof r.name === "string" &&
          r.name.trim() &&
          r.name.length <= 80 &&
          typeof r.account === "string" &&
          StrKey.isValidEd25519PublicKey(r.account) &&
          r.account !== shop &&
          r.account !== issuer &&
          positive(r.value),
      );
      check(r.kind === "fixed" || r.kind === "bps");
      if (r.from !== undefined || r.tier !== undefined)
        check(positive(r.from!) && positive(r.tier!) && r.from! >= 2);
      if (r.kind === "bps")
        check(r.value < 10000 && (r.tier === undefined || r.tier < 10000));
      const amount = calculateShare(line, l.quantity, r);
      left -= amount;
      check(left > 0n);
      const old = recipients.get(r.account);
      recipients.set(r.account, {
        account: r.account,
        name: old?.name ?? r.name,
        amount: String(BigInt(old?.amount ?? 0) + amount),
      });
    }
    remainder += left;
  }
  check(
    recipients.size <= 9 &&
      gross <= 9223372036854775807n &&
      String(gross) === total,
  );
  return {
    total,
    items,
    payouts: [
      ...recipients.values(),
      { account: shop, name: "Store", amount: String(remainder) },
    ],
  };
}

export function canReceive(lines: any[], issuer: string, amount: string) {
  const line = lines.find(
    (l) => l.asset_code === "USDC" && l.asset_issuer === issuer,
  );
  if (!line?.is_authorized) return false;
  const units = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(7, "0"));
  };
  return (
    units(line.limit) -
      units(line.balance) -
      units(line.buying_liabilities ?? "0") >=
    BigInt(amount)
  );
}

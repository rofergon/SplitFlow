import { money, type Payout } from "../shared/money";
export type Entry = {
  id: string;
  ref?: string;
  created: string;
  status: string;
  total?: string;
  refunded?: string;
  release: number;
  hash?: string;
  payouts: Payout[];
  woo?: boolean;
  blocked?: boolean;
  delayed?: boolean;
  items?: string[];
};
export type Report = {
  orders: Entry[];
  shop: string | null;
  account: string | null;
  store?: string;
};
export function displayAmount(row: Entry, partner: boolean) {
  if (row.status === "Refunded") return 0n;
  return partner
    ? BigInt(row.payouts[0]?.amount ?? 0)
    : BigInt(row.total ?? 0) - BigInt(row.refunded ?? 0);
}
export function summary(rows: Entry[], shop: string | null) {
  let sales = 0n,
    merchant = 0n,
    partners = 0n,
    held = 0n,
    settled = 0n;
  const byWallet = new Map<
    string,
    { account: string; name: string; pending: bigint; received: bigint }
  >();
  for (const row of rows) {
    if (!["Paid", "Settled"].includes(row.status)) continue;
    for (const p of row.payouts) {
      const amount = BigInt(p.amount);
      sales += amount;
      if (row.status === "Paid") held += amount;
      else settled += amount;
      if (p.account === shop) {
        merchant += amount;
        continue;
      }
      partners += amount;
      const entry = byWallet.get(p.account) ?? {
        account: p.account,
        name: p.name,
        pending: 0n,
        received: 0n,
      };
      if (row.status === "Paid") entry.pending += amount;
      else entry.received += amount;
      byWallet.set(p.account, entry);
    }
  }
  return {
    sales,
    merchant,
    partners,
    held,
    settled,
    byWallet: [...byWallet.values()],
  };
}
export function preview(partner: boolean, now: number): Report {
  const orders = Array.from({ length: 26 }, (_, i) => {
    const status =
      i % 11 === 3
        ? "Refunded"
        : i % 11 === 6
          ? "Open"
          : i === 1 || i === 4
            ? "Paid"
            : "Settled";
    const q = [1, 3, 1, 2, 1, 2, 4][i % 7];
    const payouts = [
      {
        name: "North Workshop",
        account: "DEMO-WORKSHOP",
        amount: String(60000000 * q),
      },
      {
        name: "Sun Studio",
        account: "DEMO-STUDIO",
        amount: String(20000000 * q),
      },
      {
        name: "Tinta Raíz",
        account: "DEMO-SHOP",
        amount: String(120000000 * q),
      },
    ];
    return {
      id: "DEMO-" + (1064 - i),
      ref: String(1064 - i),
      status,
      created: new Date(
        now - (i * 0.62 + (i % 3) * 0.31) * 86400000,
      ).toISOString(),
      total: String(200000000 * q),
      release: i === 4 ? 0 : Math.floor(now / 1000) + 90,
      blocked: i === 4,
      items: [q + " × Horizon"],
      payouts: partner ? payouts.slice(0, 1) : payouts,
    };
  });
  return {
    orders,
    shop: partner ? null : "DEMO-SHOP",
    account: partner ? "DEMO-WORKSHOP" : null,
  };
}
export function csv(rows: Entry[]) {
  const quote = (value: string) =>
    '"' +
    (/^[\s]*[=+@-]/.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"';
  const lines = [
    [
      "SplitFlow",
      "Reference",
      "UTC",
      "Status",
      "Partner",
      "Account",
      "Net USDC",
      "Transaction",
    ],
  ];
  for (const r of rows)
    for (const p of r.payouts)
      lines.push([
        r.id,
        r.ref || "",
        r.created,
        r.status,
        p.name,
        p.account,
        ["Paid", "Settled"].includes(r.status) ? money(p.amount) : "0.00",
        r.hash || "",
      ]);
  return lines.map((line) => line.map(quote).join(",")).join("\r\n");
}

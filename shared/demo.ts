import { calculateShare } from "./money";
export type Scenario = {
  price: number;
  quantity: number;
  discount: number;
  cost: number;
  royalty: number;
};
export const initial: Scenario = {
  price: 2000,
  quantity: 1,
  discount: 0,
  cost: 600,
  royalty: 1000,
};
export function simulate(s: Scenario) {
  const { price, quantity, discount, cost, royalty } = s;
  if (
    ![price, quantity, discount, cost, royalty].every(Number.isSafeInteger) ||
    price < 1 ||
    price > 10000000 ||
    quantity < 1 ||
    quantity > 999 ||
    discount < 0 ||
    discount >= 10000 ||
    cost < 1 ||
    royalty < 1 ||
    royalty >= 10000
  )
    return null;
  const cents = Math.round((price * quantity * (10000 - discount)) / 10000);
  const total = BigInt(cents) * 100000n;
  const shop = calculateShare(total, quantity, { kind: "fixed", value: cost });
  const artist = calculateShare(total, quantity, {
    kind: "bps",
    value: royalty,
  });
  if (shop + artist >= total || artist <= 0n) return null;
  return { total, cents, shares: [shop, artist, total - shop - artist] };
}

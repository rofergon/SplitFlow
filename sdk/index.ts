// Server-only. The secret belongs on your backend, never in checkout JS.
import { createHmac, randomBytes } from "node:crypto";
import type { Line } from "../server/allocate";
export type { Line, Rule } from "../server/allocate";
export function splitFlow(origin: string, secret: string) {
  const base = new URL("/api/", origin);
  if (
    base.protocol !== "https:" &&
    !["127.0.0.1", "localhost"].includes(base.hostname)
  )
    throw Error("HTTPS required");
  if (!secret) throw Error("Missing merchant key");
  async function post<T>(path: string, params: object): Promise<T> {
    const nonce = randomBytes(16).toString("hex"),
      time = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify(params);
    const signature = createHmac("sha256", secret)
      .update(time + "." + nonce + "." + body)
      .digest("hex");
    const response = await fetch(new URL(path, base), {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "X-Nonce": nonce,
        "X-Time": time,
        "X-Sign": signature,
      },
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok)
      throw Error(
        "SplitFlow " + response.status + " " + (await response.text()),
      );
    return response.json() as Promise<T>;
  }
  function action(id: string, action: string, target?: string) {
    if (!/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid order ID");
    return post<{
      id: string;
      status: string;
      refunded: string;
      total: string;
      release: number;
      events: { hash: string; kind: string }[];
    }>("orders/" + id, { action, id, target });
  }
  return {
    create(
      reference: string,
      lines: Line[],
      options: { hold?: number; delivery?: boolean } = {},
    ) {
      const total = lines.reduce((a, l) => a + BigInt(l.cents) * 100000n, 0n);
      return post<{ id: string; url: string; splitTotal: string }>("orders", {
        action: "integrate",
        reference,
        attempt: randomBytes(16).toString("hex"),
        total: String(total),
        lines,
        hold: options.hold,
        delivery: options.delivery,
      });
    },
    status: (id: string) => action(id, "status"),
    refund: (id: string, cumulativeCents?: number) =>
      action(
        id,
        "refund",
        cumulativeCents === undefined
          ? undefined
          : String(BigInt(cumulativeCents) * 100000n),
      ),
    delivered: (id: string) => action(id, "delivered"),
    dashboard: () =>
      post<{ url: string }>("portal/session", { action: "portal" }),
  };
}

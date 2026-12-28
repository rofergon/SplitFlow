import { simulate } from "../shared/demo";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { Operation as O, StrKey } from "@stellar/stellar-sdk";
import { canReceive, allocate, type Plan } from "./allocate";
import {
  activeContract,
  asset,
  client,
  keys,
  op,
  read,
  send,
  until,
  total,
  net,
} from "./chain";
import { sql, limit, verify, rand, mac } from "./db";
import { scheduler, holdValid } from "./schedule";
import portal from "./portal";
const app = new Hono();
app.route("/portal", portal);
const [shop, artist, work, issuer] = keys();
const config = {
  contract: activeContract,
  configurable: !!(process.env.TIMED_CONTRACT || process.env.SPLIT_CONTRACT),
  timed: !!process.env.TIMED_CONTRACT,
  issuer: issuer.publicKey(),
  asset: asset().contractId(net),
  shop: shop.publicKey(),
  artist: artist.publicKey(),
  workshop: work.publicKey(),
};
const run = scheduler();
app.onError((e, c) => {
  if (e instanceof SyntaxError) return c.text("Invalid JSON", 400);
  console.error(e.message);
  return c.json({ error: "Testnet confirmation failed. Try again." }, 503);
});
app.get("/config", (c) => c.json(config));
app.post("/wallet/:step", async (c) => {
  if (!["create", "mint"].includes(c.req.param("step")))
    return c.text("Invalid step", 400);
  const { pub, session } = await c.req.json<{ pub: string; session: string }>();
  if (!StrKey.isValidEd25519PublicKey(pub) || !/^[a-f0-9]{32}$/.test(session))
    return c.text("Invalid", 400);
  const s = mac(session);
  return run("wallet:" + pub, async () => {
    let [w] =
      await sql`select * from wallets where session=${s} and pub=${pub}`;
    if (!w) {
      const [used] =
        await sql`select 1 from wallets where pub=${pub} or session=${s}`;
      if (used) return c.text("Wallet already linked", 409);
      if (!(await limit("wallet" + (c.req.header("x-real-ip") || "local"), 15)))
        return c.text("Limit", 429);
      await sql`insert into wallets(session,pub) values(${s},${pub})`;
    }
    if (!w?.funded) {
      const exists = await client.getAccount(pub).then(
        () => true,
        () => false,
      );
      if (!exists)
        await run("shop", () =>
          send(
            shop,
            [O.createAccount({ destination: pub, startingBalance: "3" })],
            false,
          ),
        );
      await sql`update wallets set funded=true where pub=${pub}`;
    }
    if (c.req.param("step") === "mint" && !w?.minted) {
      await run("issuer", () =>
        send(
          issuer,
          [O.payment({ destination: pub, asset: asset(), amount: "100" })],
          false,
        ),
      );
      await sql`update wallets set minted=true where pub=${pub}`;
    }
    return c.json({ ok: true });
  });
});
app.post("/orders", async (c) => {
  const raw = await c.req.text(),
    b = JSON.parse(raw);
  if (!b || typeof b !== "object" || Array.isArray(b))
    return c.text("Invalid", 400);
  const woo = b.woo ? String(b.woo) : null;
  const integrated = b.action === "integrate";
  if (
    integrated &&
    (woo ||
      typeof b.reference !== "string" ||
      !/^[\w.-]{1,72}$/.test(b.reference) ||
      !b.lines ||
      !(await verify(c.req.raw, raw)))
  )
    return c.text("Invalid", 403);
  const hold = b.hold ?? 90,
    delivery = b.delivery ?? false;
  if (!holdValid(hold, delivery)) return c.text("Invalid schedule", 400);
  if ((hold !== 90 || delivery) && ((!woo && !integrated) || !config.timed))
    return c.text("Timed contract required", 409);
  const simulation = b.action === "simulate";
  if (
    simulation &&
    (woo ||
      !process.env.SIMULATION_KEY ||
      !(await verify(c.req.raw, raw, process.env.SIMULATION_KEY)))
  )
    return c.text("Invalid", 403);
  if (
    woo &&
    (b.action !== "create" ||
      !/^\d+$/.test(woo) ||
      !(await verify(c.req.raw, raw)))
  )
    return c.text("Invalid", 403);
  if (!/^[a-f0-9]{32}$/.test(b.attempt)) return c.text("Invalid", 400);
  let plan: Plan | undefined;
  if (b.action === "demo") {
    const result = b.scenario && simulate(b.scenario);
    if (!result || !config.configurable || b.lines || woo)
      return c.text("Invalid demo", 400);
    const { quantity, cost, royalty } = b.scenario;
    plan = allocate(
      [
        {
          product: "Horizon T-shirt",
          quantity,
          cents: result.cents,
          rules: [
            {
              name: "Workshop",
              account: config.workshop,
              kind: "fixed",
              value: cost,
            },
            {
              name: "Illustrator",
              account: config.artist,
              kind: "bps",
              value: royalty,
            },
          ],
        },
      ],
      String(result.total),
      config.shop,
      config.issuer,
    );
  } else if (b.lines !== undefined) {
    if (!woo && !simulation && !integrated) return c.text("Forbidden", 403);
    if (!config.configurable)
      return c.text("Deploy configurable contract first", 409);
    try {
      plan = allocate(b.lines, b.total, config.shop, config.issuer);
    } catch {
      return c.text("Invalid product rules or total", 400);
    }
  } else if (simulation || (woo && b.total !== String(total)))
    return c.text("Invalid", 400);
  const ref = mac(
    integrated
      ? "api:" + b.reference
      : (woo || (simulation ? "simulation" : "demo")) + ":" + b.attempt,
  );
  const snapshot = plan ? JSON.stringify(plan) : null;
  return run("order:" + ref, async () => {
    const records = await sql`select * from orders where ref=${ref}`;
    let o: (typeof records)[number] | undefined = records[0];
    if (
      o &&
      (o.plan !== snapshot || o.hold !== hold || o.delivery !== delivery)
    )
      return c.text("Order already has different rules", 409);
    // Rotate only after verifying expiration on the original contract. A lost
    // response or an RPC outage must never create a second payable order.
    if (
      o &&
      (woo || integrated) &&
      ["Expired", "Pending", "Open"].includes(o.status) &&
      Number(o.deadline) <= Date.now() / 1000
    ) {
      const previous = await read(
        o.id,
        o.contract ?? process.env.CONTRACT ?? activeContract,
      );
      if (previous.state === "Expired") {
        await sql`update orders set status='Expired',ref=null where id=${o.id} and ref=${ref}`;
        o = undefined;
      }
    }
    if (!o) {
      if (
        !woo &&
        !integrated &&
        !(await limit("order" + (c.req.header("x-real-ip") || "local"), 40))
      )
        return c.text("Limit", 429);
      if (plan) {
        const checks = await Promise.all(
          plan.payouts.map(async (p) => {
            const response = await fetch(
              "https://horizon-testnet.stellar.org/accounts/" + p.account,
              { signal: AbortSignal.timeout(8000) },
            );
            if (response.status === 404) return false;
            if (!response.ok) throw Error("Horizon unavailable");
            return canReceive(
              (await response.json()).balances,
              config.issuer,
              p.amount,
            );
          }),
        );
        if (checks.includes(false))
          return c.text(
            "Check recipients' test USDC trustlines and limits",
            422,
          );
      }
      const id = rand();
      [o] =
        await sql`insert into orders(id,ref,token,woo,deadline,contract,plan,hold,delivery,merchant_ref,next_check) values(${id},${ref},${rand()},${woo},${until()},${config.contract},${snapshot},${hold},${delivery},${integrated ? b.reference : null},now()+interval '2 minutes') returning *`;
    }
    if (!o) throw Error("Missing order");
    const record = o;
    if (record.status === "Pending") {
      // Persist the distribution first. A delayed RPC response can otherwise
      // let the event scanner mark the order open without its allocations.
      const payouts = plan?.payouts ?? [
        { account: config.workshop, amount: "60000000" },
        { account: config.artist, amount: "20000000" },
        { account: config.shop, amount: "120000000" },
      ];
      await sql`insert into allocations ${sql(payouts.map(({ account, amount }) => ({ id: record.id, account, amount })))} on conflict do nothing`;
      const existing = await read(
        o.id,
        o.contract ?? (process.env.CONTRACT || config.contract),
      ).catch(() => null);
      if (!existing)
        await run("shop", () =>
          send(shop, [
            op(
              "create_order",
              record.id,
              +record.deadline,
              record.contract ?? (process.env.CONTRACT || config.contract),
              plan,
              hold,
              delivery,
            ),
          ]),
        );
      await sql`update orders set status='Open',next_check=to_timestamp(deadline) where id=${record.id} and status='Pending'`;
    }
    return c.json({
      id: o.id,
      token: o.token,
      splitTotal: plan?.total,
      url:
        (process.env.ORIGIN || "http://localhost:3000") +
        "/checkout#" +
        o.id +
        "." +
        o.token,
    });
  });
});
app.all("/orders/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const id = c.req.param("id");
  if (!/^[a-f0-9]{32}$/.test(id)) return c.text("Missing", 404);
  if (!["GET", "POST"].includes(c.req.method)) return c.text("Method", 405);
  const [o] = await sql`select * from orders where id=${id}`;
  if (!o) return c.text("Missing", 404);
  const post = c.req.method === "POST";
  const raw = post ? await c.req.text() : "";
  const admin =
    post && (await verify(c.req.raw, raw)) && JSON.parse(raw).id === id;
  const auth = c.req.header("Authorization");
  const age = Date.now() - o.created.getTime();
  const receipt = "r_" + mac("receipt:" + id + ":" + o.token);
  const readOnly = auth === "Bearer " + receipt && age < 35 * 86400000;
  if (
    !admin &&
    !(readOnly && !post) &&
    (auth !== "Bearer " + o.token || age > 3600000)
  )
    return c.text("Forbidden", 403);
  const contract = o.contract ?? (process.env.CONTRACT || config.contract);
  const body = post ? JSON.parse(raw) : { action: "status" };
  const action = body?.action;
  if (!["status", "refund", "delivered"].includes(action))
    return c.text("Invalid action", 400);
  if (action === "refund" || action === "delivered") {
    if (
      !admin &&
      (o.woo || o.merchant_ref || action === "delivered" || age > 3600000)
    )
      return c.text("Forbidden", 403);
    const target = body.target;
    const amount = o.plan ? JSON.parse(o.plan).total : String(total);
    if (
      target !== undefined &&
      (!admin ||
        typeof target !== "string" ||
        !/^[1-9]\d{0,18}$/.test(target) ||
        BigInt(target) > BigInt(amount))
    )
      return c.text("Invalid target", 400);
    const method =
      action === "delivered"
        ? "delivered"
        : target && target !== amount
          ? "refund_to"
          : "refund";
    if (method !== "refund" && contract !== process.env.TIMED_CONTRACT)
      return c.text("Timed contract required", 409);
    const accepted = await run(
      "shop",
      async () => {
        const latest = await read(id, contract);
        if (action === "refund") {
          const wanted = BigInt(target ?? amount);
          const current =
            latest.state === "Refunded"
              ? BigInt(amount)
              : BigInt(latest.refunded ?? 0);
          if (wanted === current) return true;
          if (wanted < current || latest.state !== "Paid") return false;
          if (body.previous !== undefined && String(current) !== body.previous)
            return false;
          if (!admin && Number(latest.release) <= Date.now() / 1000)
            return false;
        } else {
          if (!o.delivery || latest.state !== "Paid") return false;
          if (!latest.delivery) return true;
        }
        await send(shop, [op(method, id, target, contract)]);
        return true;
      },
      true,
    );
    if (!accepted)
      return c.text("Order state changed. Refresh the receipt.", 409);
  }
  const state = await read(id, contract);
  const events =
    await sql`select kind,hash from chain_events where id=${id} order by idx`;
  return c.json({
    id,
    woo: o.woo || o.merchant_ref,
    receipt,
    readOnly,
    hold: o.hold,
    delivery: state.delivery ?? false,
    refunded:
      state.state === "Refunded"
        ? String(state.total)
        : String(state.refunded ?? 0),
    blocked: o.failures >= 3 && state.state === "Paid",
    total: String(state.total),
    plan: o.plan ? JSON.parse(o.plan) : null,
    contract,
    status: state.state,
    release: Number(state.release),
    events,
    returnUrl: o.woo || o.merchant_ref ? process.env.STORE_URL : null,
  });
});
serve({ fetch: app.fetch, port: Number(process.env.API_PORT || 3401) });

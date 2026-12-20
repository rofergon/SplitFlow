import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { Operation as O, StrKey } from "@stellar/stellar-sdk";
import { asset, keys, op, read, send, until, total, net } from "./chain";
import { sql, limit, verify, rand, mac } from "./db";
const app = new Hono();
const [shop, artist, work, issuer] = keys();
const config = {
  contract: process.env.CONTRACT,
  issuer: issuer.publicKey(),
  asset: asset().contractId(net),
  shop: shop.publicKey(),
  artist: artist.publicKey(),
  workshop: work.publicKey(),
};
let queue = Promise.resolve();
function serial<T>(fn: () => Promise<T>) {
  const r = queue.then(fn);
  queue = r.then(
    () => {},
    () => {},
  );
  return r;
}
app.onError((e, c) => {
  console.error(e.message);
  return c.json(
    { error: "Testnet confirmation failed. Try again." },
    503,
  );
});
app.get("/config", (c) => c.json(config));
app.post("/wallet/:step", async (c) => {
  const { pub, session } = await c.req.json<{ pub: string; session: string }>();
  if (!StrKey.isValidEd25519PublicKey(pub) || !/^[a-f0-9]{32}$/.test(session))
    return c.text("Invalid", 400);
  const s = mac(session);
  return serial(async () => {
    let [w] =
      await sql`select * from wallets where session=${s} and pub=${pub}`;
    if (!w) {
      if (!(await limit("wallet" + (c.req.header("x-real-ip") || "local"), 15)))
        return c.text("Limit", 429);
      await sql`insert into wallets(session,pub) values(${s},${pub})`;
    }
    if (!w?.funded) {
      await send(
        shop,
        [O.createAccount({ destination: pub, startingBalance: "3" })],
        false,
      );
      await sql`update wallets set funded=true where pub=${pub}`;
    }
    if (c.req.param("step") === "mint" && !w?.minted) {
      await send(
        issuer,
        [O.payment({ destination: pub, asset: asset(), amount: "100" })],
        false,
      );
      await sql`update wallets set minted=true where pub=${pub}`;
    }
    return c.json({ ok: true });
  });
});
app.post("/orders", async (c) => {
  const raw = await c.req.text(),
    b = JSON.parse(raw);
  const woo = b.woo ? String(b.woo) : null;
  if (
    woo &&
    (!(await verify(c.req.raw, raw)) ||
      b.action !== "create" ||
      b.total !== String(total))
  )
    return c.text("Invalid", 403);
  if (!/^[a-f0-9]{32}$/.test(b.attempt)) return c.text("Invalid", 400);
  const ref = mac((woo || "demo") + ":" + b.attempt);
  return serial(async () => {
    let [o] = await sql`select * from orders where ref=${ref}`;
    if (!o) {
      if (
        !woo &&
        !(await limit("order" + (c.req.header("x-real-ip") || "local"), 40))
      )
        return c.text("Limit", 429);
      const id = rand();
      [o] =
        await sql`insert into orders(id,ref,token,woo,deadline,contract) values(${id},${ref},${rand()},${woo},${until()},${config.contract}) returning *`;
    }
    if (o.status === "Pending") {
      const existing = await read(o.id, o.contract ?? config.contract).catch(() => null);
      if (!existing) await send(shop, [op("create_order", o.id, +o.deadline, o.contract ?? config.contract)]);
      await sql.begin(async (q) => {
        for (const [account, amount] of [
          [config.workshop, 60000000],
          [config.artist, 20000000],
          [config.shop, 120000000],
        ] as const)
          await q`insert into allocations values(${o.id},${account},${amount}) on conflict do nothing`;
        await q`update orders set status='Open' where id=${o.id} and status='Pending'`;
      });
    }
    return c.json({
      id: o.id,
      token: o.token,
      url:
        (process.env.ORIGIN || "http://localhost:3000") +
        "/#" +
        o.id +
        "." +
        o.token,
    });
  });
});
app.all("/orders/:id", async (c) => {
  const id = c.req.param("id");
  const [o] = await sql`select * from orders where id=${id}`;
  if (!o) return c.text("Missing", 404);
  const post = c.req.method === "POST";
  const raw = post ? await c.req.text() : "";
  const admin =
    post && (await verify(c.req.raw, raw)) && JSON.parse(raw).id === id;
  if (
    !admin &&
    (c.req.header("Authorization") !== "Bearer " + o.token ||
      Date.now() - o.created.getTime() > 3600000)
  )
    return c.text("Forbidden", 403);
  if (post && JSON.parse(raw).action === "refund") {
    if (o.woo && !admin) return c.text("Forbidden", 403);
    await serial(() => send(shop, [op("refund", id, undefined, o.contract ?? config.contract)]));
  }
  const contract = o.contract ?? config.contract;
  const state = await read(id, contract);
  const events =
    await sql`select kind,hash from chain_events where id=${id} order by idx`;
  return c.json({
    id,
    woo: o.woo,
    contract,
    status: state.state,
    release: Number(state.release),
    events,
    returnUrl: o.woo ? process.env.STORE_URL : null,
  });
});
serve({ fetch: app.fetch, port: 3401 });

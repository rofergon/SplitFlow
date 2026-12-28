import { Hono } from "hono";
import { mac, rand, sql, verify } from "./db";
import { keys } from "./chain";
import { adjusted, example, type Plan } from "../shared/money";

type Session = { account: string | null; expires: Date; digest: string };
const portal = new Hono<{ Variables: { session: Session } }>();
const [shop, artist, work] = keys().map((k) => k.publicKey());
const origin = process.env.ORIGIN || "http://localhost:3000";
async function issue(account: string | null) {
  const token = rand() + rand();
  await sql`delete from portal_sessions where expires <= now()`;
  await sql`insert into portal_sessions values(${mac("portal:" + token)},${account},now()+${account ? 86400 : 3600} * interval '1 second')`;
  return origin + (account ? "/partners#" : "/dashboard#") + token;
}
portal.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
portal.post("/session", async (c) => {
  const raw = await c.req.text();
  if (!(await verify(c.req.raw, raw)) || JSON.parse(raw).action !== "portal")
    return c.text("Forbidden", 403);
  return c.json({ url: await issue(null) });
});
portal.use("*", async (c, next) => {
  const token = c.req
    .header("Authorization")
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return c.text("Forbidden", 403);
  const digest = mac("portal:" + token);
  const [session] = await sql<
    Session[]
  >`select account,expires,digest from portal_sessions where digest=${digest} and expires>now()`;
  if (!session) return c.text("Expired", 403);
  c.set("session", session);
  await next();
});
portal.post("/logout", async (c) => {
  const { digest } = c.get("session");
  await sql`delete from portal_sessions where digest=${digest}`;
  return c.json({ ok: true });
});
portal.post("/invite", async (c) => {
  if (c.get("session").account) return c.text("Forbidden", 403);
  const { account, revoke } = await c.req.json<{
    account: string;
    revoke?: boolean;
  }>();
  if (typeof account !== "string" || account === shop)
    return c.text("Invalid", 400);
  const [found] =
    await sql`select 1 from allocations join orders using(id) where account=${account} and (woo is not null or merchant_ref is not null) limit 1`;
  if (!found) return c.text("Missing", 404);
  if (revoke) {
    await sql`delete from portal_sessions where account=${account}`;
    return c.json({ ok: true });
  }
  return c.json({ url: await issue(account) });
});
portal.get("/report", async (c) => {
  const session = c.get("session");
  const rows =
    await sql`select id,woo,merchant_ref,plan,created,status,release_at,refunded,failures,
    exists(select 1 from outbox b where b.id=o.id and b.attempt>=3) as delayed,
    (select hash from chain_events e where e.id=o.id order by idx desc limit 1) as hash
    from orders o where (woo is not null or merchant_ref is not null)
    and (${session.account}::text is null or exists(select 1 from allocations a where a.id=o.id and a.account=${session.account}))
    order by created desc`;
  const orders = rows.map((r) => {
    const plan: Plan = r.plan
      ? JSON.parse(r.plan)
      : example(shop, artist, work);
    const refunded = r.status === "Refunded" ? plan.total : String(r.refunded);
    const payouts = adjusted(plan, refunded).filter(
      (p) => !session.account || p.account === session.account,
    );
    const record = {
      id: r.id,
      created: r.created,
      status: r.status,
      release: Number(r.release_at),
      hash: r.hash,
      payouts,
      blocked: r.status === "Paid" && r.failures >= 3,
    };
    if (session.account) return record;
    return {
      ...record,
      ref: r.woo ?? r.merchant_ref,
      woo: !!r.woo,
      delayed: r.delayed,
      total: plan.total,
      refunded,
      items: plan.items,
    };
  });
  return c.json({
    orders,
    shop: session.account ? null : shop,
    account: session.account,
    expires: session.expires,
    store: session.account ? null : process.env.STORE_URL,
  });
});
portal.all("*", (c) => c.text("Missing", 404));
export default portal;

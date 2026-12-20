import "dotenv/config";
import postgres from "postgres";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
export const sql = postgres({
  host: process.env.DB_HOST || "127.0.0.1",
  port: process.env.DB_HOST ? 5432 : 55439,
  user: "postgres",
  database: "postgres",
  password: process.env.POSTGRES_PASSWORD,
  onnotice: () => {},
});
await sql.unsafe(`
create table if not exists orders(id text primary key,ref text unique,token text,woo text,deadline bigint,status text default 'Pending',created timestamptz default now());
alter table orders add column if not exists contract text;
create table if not exists allocations(id text references orders,account text,amount bigint,primary key(id,account));
create table if not exists chain_events(network text,hash text,idx text,id text,kind text,primary key(network,hash,idx));
create table if not exists sync_cursor(contract text primary key,pos text);
create table if not exists outbox(hash text primary key,id text,attempt int default 0,due timestamptz default now());
create table if not exists nonces(n text primary key);
create table if not exists limits(k text primary key,n int);
create table if not exists wallets(pub text primary key,session text unique,funded boolean default false,minted boolean default false);
`);
export const mac = (s: string) =>
  createHmac("sha256", process.env.HMAC_KEY!).update(s).digest("hex");
export const rand = () => randomBytes(16).toString("hex");
export function signed(body: string) {
  const date = String(Math.floor(Date.now() / 1000)),
    nonce = rand();
  return {
    "Content-Type": "application/json",
    "X-Time": date,
    "X-Nonce": nonce,
    "X-Sign": mac(date + "." + nonce + "." + body),
  };
}
export async function verify(req: Request, body: string) {
  const date = req.headers.get("X-Time"),
    nonce = req.headers.get("X-Nonce"),
    sig = req.headers.get("X-Sign") || "";
  if (
    !date ||
    !nonce ||
    !Number.isFinite(+date) ||
    Math.abs(+date - Date.now() / 1000) > 300 ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    !timingSafeEqual(
      Buffer.from(sig),
      Buffer.from(mac(date + "." + nonce + "." + body)),
    )
  )
    return false;
  return (
    (await sql`insert into nonces values(${nonce}) on conflict do nothing`)
      .count === 1
  );
}
export async function limit(key: string, max: number) {
  const k = mac(key + Math.floor(Date.now() / 3600000));
  const [r] =
    await sql`insert into limits values(${k},1) on conflict(k) do update set n=limits.n+1 returning n`;
  return r.n <= max;
}

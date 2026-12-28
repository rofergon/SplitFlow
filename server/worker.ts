import {
  activeContract,
  client,
  read,
  keys,
  send,
  op,
  sleep,
  total,
  net,
  asset,
} from "./chain";
import { scValToNative as decode } from "@stellar/stellar-sdk";
import { sql, signed } from "./db";
import { retrySeconds } from "./schedule";
const cid = activeContract;
const worker = keys()[4];
async function scan() {
  await scanContract(cid).catch((e) => console.error("Scan", cid, String(e)));
  const legacy =
    await sql`select distinct coalesce(contract,${process.env.CONTRACT || cid}) as contract from orders
    where coalesce(contract,${process.env.CONTRACT || cid}) <> ${cid} and status in ('Pending','Open','Paid')`;
  for (const row of legacy)
    await scanContract(row.contract).catch((e) =>
      console.error("Scan", row.contract, String(e)),
    );
}
async function scanContract(cid: string) {
  const [row] = await sql`select * from sync_cursor where contract=${cid}`;
  const page: { cursor: string } | { startLedger: number } = row
    ? { cursor: String(row.pos) }
    : { startLedger: (await client.getLatestLedger()).sequence - 500 };
  const r = await client.getEvents({
    ...page,
    filters: [{ type: "contract", contractIds: [cid] }],
    limit: 100,
  });
  for (const event of r.events) {
    if (event.contractId?.contractId() !== cid) continue;
    const [kind, bytes] = event.topic.map((t) => decode(t));
    const id = Buffer.from(bytes).toString("hex");
    const [amount, token, release, refunded] = decode(event.value);
    const status = ["Partial", "Delivered"].includes(kind) ? "Paid" : kind;
    if (!["Open", "Paid", "Settled", "Refunded"].includes(status)) continue;
    const [expected] =
      await sql`select plan from orders where id=${id} and coalesce(contract,${process.env.CONTRACT || activeContract})=${cid}`;
    if (!expected) continue;
    if (
      amount !==
        BigInt(expected.plan ? JSON.parse(expected.plan).total : total) ||
      token !== asset().contractId(net)
    )
      throw Error("Invalid amount or asset");
    const hash = event.txHash;
    if ((await client.getTransaction(hash)).status !== "SUCCESS")
      throw Error("Unconfirmed " + hash);
    await sql.begin(async (q) => {
      const inserted =
        await q`insert into chain_events values('testnet',${hash},${event.id},${id},${kind}) on conflict do nothing`;
      if (!inserted.count) return;
      const [order] = await q`update orders set status=${status},failures=0,
        release_at=${String(release ?? 0)},refunded=${String(refunded ?? (status === "Refunded" ? amount : 0))},
        next_check=case when ${status}='Open' then to_timestamp(deadline) else to_timestamp(${Number(release ?? 0)}) end
        where id=${id} and coalesce(contract,${process.env.CONTRACT || activeContract})=${cid} returning woo`;
      if (order?.woo && kind !== "Open")
        await q`insert into outbox(hash,id) values(${hash},${id}) on conflict do nothing`;
    });
  }
  await sql`insert into sync_cursor values(${cid},${r.cursor}) on conflict(contract) do update set pos=excluded.pos`;
}
async function settle() {
  const due = await sql`select id,contract,status,failures from orders
    where status in ('Paid','Pending','Open') and next_check<=now()
    order by (status='Paid') desc,next_check limit 50`;
  for (const { id, contract, status, failures } of due) {
    const original = contract ?? (process.env.CONTRACT || cid);
    try {
      const o = await read(id, original);
      const release = Number(o.release);
      if (o.state === "Paid" && Date.now() / 1000 >= release)
        await send(worker, [op("settle", id, undefined, original)]);
      // Scanning records the authoritative transaction, queues the webhook
      // and updates the status. Avoid overwriting newer events on a race.
      const next =
        o.state === "Open"
          ? Number(o.until)
          : o.state === "Paid" && release > Date.now() / 1000
            ? release
            : Date.now() / 1000 + 60;
      await sql`update orders set next_check=to_timestamp(${next}),failures=0,
        release_at=${release},status=case when ${o.state}='Expired' then 'Expired' else status end
        where id=${id} and status=${status}`;
    } catch (e) {
      console.error(id, String(e));
      await sql`update orders set failures=failures+1,next_check=now()+${retrySeconds(failures)} * interval '1 second'
        where id=${id} and status=${status}`;
    }
  }
}
async function notify() {
  for (const r of await sql`select * from outbox join orders using(id) where due<=now()`) {
    const body = JSON.stringify({ id: r.id, woo: r.woo });
    try {
      const res = await fetch(process.env.WEBHOOK!, {
        method: "POST",
        body,
        headers: signed(body),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok || (await res.text()) !== "ok")
        throw Error("Webhook " + res.status);
      await sql`delete from outbox where hash=${r.hash}`;
    } catch (e) {
      console.error(String(e));
      await sql`update outbox set attempt=attempt+1,due=now()+least(300,power(2,least(9,attempt))) * interval '1 second' where hash=${r.hash}`;
    }
  }
}
async function loop(task: () => Promise<void>, ms: number) {
  for (;;) {
    try {
      await task();
    } catch (e) {
      console.error(String(e));
    }
    await sleep(ms);
  }
}
void loop(scan, 3500);
void loop(settle, 4000);
void loop(notify, 3000);

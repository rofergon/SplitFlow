import {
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
const cid = process.env.CONTRACT!;
const worker = keys()[4];
async function scan() {
  await scanContract(cid);
  const legacy = await sql`select distinct contract from orders
    where contract <> ${cid} and status in ('Pending','Open','Paid')`;
  for (const row of legacy) await scanContract(row.contract);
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
    const [amount, token] = decode(event.value);
    if (amount !== total || token !== asset().contractId(net))
      throw Error("Invalid amount or asset");
    const hash = event.txHash;
    if ((await client.getTransaction(hash)).status !== "SUCCESS")
      throw Error("Unconfirmed " + hash);
    await sql.begin(async (q) => {
      const inserted =
        await q`insert into chain_events values('testnet',${hash},${event.id},${id},${kind}) on conflict do nothing`;
      if (!inserted.count) return;
      const [order] =
        await q`update orders set status=${kind} where id=${id} and coalesce(contract,${process.env.CONTRACT!})=${cid} returning woo`;
      if (order?.woo && kind !== "Open")
        await q`insert into outbox(hash,id) values(${hash},${id}) on conflict do nothing`;
    });
  }
  await sql`insert into sync_cursor values(${cid},${r.cursor}) on conflict(contract) do update set pos=excluded.pos`;
}
async function settle() {
  for (const {
    id, contract,
  } of await sql`select id,contract from orders where status='Paid' or (status in ('Pending','Open') and created<now()-interval '30 seconds') order by (status='Paid') desc,created`) {
    try {
      const o = await read(id, contract ?? cid);
      if (o.state === "Expired")
        await sql`update orders set status='Expired' where id=${id}`;
      if (o.state === "Paid" && Date.now() / 1000 >= Number(o.release))
        console.log(id, await send(worker, [op("settle", id, undefined, contract ?? cid)]));
    } catch (e) {
      console.error(id, String(e));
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
      await sql`update outbox set attempt=attempt+1,due=now()+least(300,power(2,attempt)) * interval '1 second' where hash=${r.hash}`;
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

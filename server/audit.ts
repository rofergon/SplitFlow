import {
  Contract,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import {
  activeContract,
  client,
  asset,
  address,
  keys,
  net,
  read,
} from "./chain";
import { sql } from "./db";
const account = await client.getAccount(keys()[4].publicKey());
const token = new Contract(asset().contractId(net));
for (const cid of new Set(
  [activeContract, process.env.CONTRACT, process.env.SPLIT_CONTRACT].filter(
    (id): id is string => !!id,
  ),
)) {
  const tx = new TransactionBuilder(account, {
    fee: "10000",
    networkPassphrase: net,
  })
    .addOperation(token.call("balance", address(cid)))
    .setTimeout(60)
    .build();
  const r = await client.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(r) || !r.result)
    throw Error("Balance unavailable");
  const balance = BigInt(scValToNative(r.result.retval));
  let held = 0n;
  for (const {
    id,
  } of await sql`select id from orders where status!='Pending' and coalesce(contract,${process.env.CONTRACT || activeContract})=${cid}`) {
    const o = await read(id, cid);
    if (o.state === "Paid") held += BigInt(o.total) - BigInt(o.refunded ?? 0n);
    console.log(id, o.state);
  }
  console.log({ cid, balance, held, unassigned: balance - held });
  if (balance < held) process.exitCode = 1;
}
console.table(await sql`select id,attempt,due from outbox`);
await sql.end();

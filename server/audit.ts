import {
  Contract,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { client, asset, address, keys, net, read } from "./chain";
import { sql } from "./db";
const account = await client.getAccount(keys()[4].publicKey());
const token = new Contract(asset().contractId(net));
const tx = new TransactionBuilder(account, {
  fee: "10000",
  networkPassphrase: net,
})
  .addOperation(token.call("balance", address(process.env.CONTRACT!)))
  .setTimeout(60)
  .build();
const r = await client.simulateTransaction(tx);
if (!rpc.Api.isSimulationSuccess(r) || !r.result)
  throw Error("Balance unavailable");
const balance = BigInt(scValToNative(r.result.retval));
let held = 0n;
for (const {
  id,
} of await sql`select distinct id from chain_events union select id from orders where status!='Pending'`) {
  const o = await read(id);
  if (o.state === "Paid") held += o.total;
  console.log(id, o.state);
}
console.log({ balance, held, unassigned: balance - held });
if (balance < held) process.exitCode = 1;
console.table(await sql`select id,attempt,due from outbox`);
await sql.end();

import "dotenv/config";
import {
  rpc,
  Networks,
  TransactionBuilder,
  Keypair,
  Asset,
  Address,
  Contract,
  nativeToScVal as val,
  scValToNative as native,
  xdr,
} from "@stellar/stellar-sdk";
import type { Plan } from "./allocate";
export const activeContract =
  process.env.TIMED_CONTRACT ||
  process.env.SPLIT_CONTRACT ||
  process.env.CONTRACT!;
export const net = Networks.TESTNET,
  client = new rpc.Server("https://soroban-testnet.stellar.org");
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function build(key: Keypair, ops: xdr.Operation[]) {
  const b = new TransactionBuilder(await client.getAccount(key.publicKey()), {
    networkPassphrase: net,
    fee: "10000",
  });
  ops.forEach((op) => b.addOperation(op));
  return b.setTimeout(90).build();
}
export async function send(
  key: Keypair,
  ops: xdr.Operation[],
  simulate = true,
  extra: Keypair[] = [],
) {
  let tx = await build(key, ops);
  if (simulate) tx = await client.prepareTransaction(tx);
  tx.sign(key, ...extra);
  const r = await client.sendTransaction(tx);
  if (r.status !== "PENDING")
    throw Error(r.status + " " + r.errorResult?.toXDR("base64"));
  for (let i = 0; i < 45; i++) {
    await sleep(1500);
    const t = await client.getTransaction(r.hash);
    if (t.status === "SUCCESS")
      return {
        hash: r.hash,
        result: t.returnValue ? native(t.returnValue) : null,
      };
    if (t.status === "FAILED") throw Error("Failed " + r.hash);
  }
  throw Error("Timeout " + r.hash);
}
export const roles = [
  "SHOP",
  "ARTIST",
  "WORKSHOP",
  "ISSUER",
  "WORKER",
  "BUYER",
];
export const keys = () => roles.map((k) => Keypair.fromSecret(process.env[k]!));
export const address = (p: string) => new Address(p).toScVal();
export const asset = () => new Asset("USDC", keys()[3].publicKey());
export const total = 200000000n;
export function op(
  method: string,
  id: string,
  arg?: string | number,
  cid = activeContract,
  plan?: Plan,
  hold = 90,
  delivery = false,
) {
  const args = [val(Buffer.from(id, "hex"))];
  const timed = cid === process.env.TIMED_CONTRACT;
  if (method === "refund_to") args.push(val(BigInt(arg!), { type: "i128" }));
  if (
    method === "create_order" &&
    (timed || cid === process.env.SPLIT_CONTRACT)
  ) {
    const [shop, artist, work] = keys();
    const payouts = plan?.payouts ?? [
      { account: work.publicKey(), amount: "60000000" },
      { account: artist.publicKey(), amount: "20000000" },
      { account: shop.publicKey(), amount: "120000000" },
    ];
    return new Contract(cid).call(
      timed ? "create_timed" : "create_split",
      ...args,
      val(BigInt(plan?.total ?? total), { type: "i128" }),
      val(BigInt(arg!), { type: "u64" }),
      xdr.ScVal.scvVec(
        payouts.map((p) =>
          xdr.ScVal.scvVec([
            address(p.account),
            val(BigInt(p.amount), { type: "i128" }),
          ]),
        ),
      ),
      ...(timed ? [val(BigInt(hold), { type: "u64" }), val(delivery)] : []),
    );
  }
  if (plan)
    throw Error("Variable orders require TIMED_CONTRACT or SPLIT_CONTRACT");
  if (method === "create_order")
    args.push(val(total, { type: "i128" }), val(BigInt(arg!), { type: "u64" }));
  if (method === "pay") args.push(address(String(arg)));
  return new Contract(cid).call(method, ...args);
}
export async function read(id: string, cid = activeContract) {
  const r = await client.simulateTransaction(
    await build(keys()[4], [op("get_order", id, undefined, cid)]),
  );
  if (!rpc.Api.isSimulationSuccess(r) || !r.result)
    throw Error("Unavailable order");
  return native(r.result.retval);
}
export const until = () => Math.floor(Date.now() / 1000) + 1800;

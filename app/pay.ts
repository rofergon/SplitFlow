import type { Order } from "./checkout/receipt";
import type { Payout } from "../shared/money";
export const random = () => crypto.randomUUID().replaceAll("-", "");
export async function api(path: string, data?: object, token = "") {
  const r = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "You’ve reached the demo limit. Try again later."
        : "Couldn’t confirm the transaction. Check your order and try again.",
    );
  return r.json();
}
export async function purchase(
  id: string,
  progress: (s: string) => void,
  token: string,
  external = false,
  displayed?: Order,
) {
  const S = await import("@stellar/stellar-sdk");
  const c = await api("config");
  const rpc = new S.rpc.Server("https://soroban-testnet.stellar.org");
  const net = S.Networks.TESTNET;
  const wallet = external ? await import("@stellar/varial-sdk") : null;
  let key: InstanceType<typeof S.Keypair> | undefined;
  let pub: string;
  if (wallet) {
    progress("Connect your Testnet wallet");
    if (!(await wallet.isConnected()).isConnected)
      throw Error("Install or unlock Varial (Freighter) in this browser.");
    const access = await wallet.requestAccess();
    if (access.error || !access.address)
      throw Error("Wallet connection declined.");
    if ((await wallet.getNetwork()).networkPassphrase !== net)
      throw Error("Switch your wallet to Stellar Testnet and retry.");
    pub = access.address;
  } else {
    key = sessionStorage.secret
      ? S.Keypair.fromSecret(sessionStorage.secret)
      : S.Keypair.random();
    sessionStorage.secret = key.secret();
    pub = key.publicKey();
  }
  const session = (sessionStorage[wallet ? "session:" + pub : "session"] ||=
    random());
  const asset = new S.Asset("USDC", c.issuer);
  const order = await api("orders/" + id, undefined, token);
  if (
    JSON.stringify(order.plan ?? null) !==
      JSON.stringify(displayed?.plan ?? null) ||
    order.hold !== (displayed?.hold ?? 90) ||
    order.delivery !== (displayed?.delivery ?? false) ||
    (displayed && displayed.contract !== order.contract)
  )
    throw Error("Payment details changed. Reload before signing.");
  const required = BigInt(order.plan?.total ?? "200000000");
  const units = (balance = "0") => {
    const [whole, part = ""] = balance.split(".");
    return BigInt(whole + part.padEnd(7, "0"));
  };
  const contract = new S.Contract(order.contract ?? c.contract);
  const arg = S.nativeToScVal(
    Uint8Array.from(id.match(/../g)!, (x) => parseInt(x, 16)),
  );
  async function build(op: ReturnType<typeof contract.call>) {
    return new S.TransactionBuilder(await rpc.getAccount(pub), {
      fee: "10000",
      networkPassphrase: net,
    })
      .addOperation(op)
      .setTimeout(60)
      .build();
  }
  async function submit(tx: Awaited<ReturnType<typeof build>>) {
    if (wallet) {
      if ((await wallet.getNetwork()).networkPassphrase !== net)
        throw Error("Select Stellar Testnet in your wallet.");
      const signed = await wallet.signTransaction(tx.toXDR(), {
        networkPassphrase: net,
        address: pub,
      });
      if (signed.error || !signed.signedTxXdr)
        throw Error("Signature cancelled.");
      const result = new S.Transaction(signed.signedTxXdr, net);
      if (
        !result.hash().every((b, i) => b === tx.hash()[i]) ||
        !result.signatures.some((sig) =>
          S.Keypair.fromPublicKey(pub).verify(tx.hash(), sig.signature),
        )
      )
        throw Error("Wallet returned an unexpected signature.");
      tx = result;
    } else tx.sign(key!);
    const r = await rpc.sendTransaction(tx);
    if (r.status !== "PENDING")
      throw Error("Testnet rejected the transaction.");
    for (let i = 0; i < 35; i++) {
      await new Promise((res) => setTimeout(res, 1800));
      const t = await rpc.getTransaction(r.hash);
      if (t.status === "SUCCESS") return;
      if (t.status === "FAILED") break;
    }
    throw Error("Couldn’t confirm the transaction.");
  }
  const horizon = new S.Horizon.Server("https://horizon-testnet.stellar.org");
  const balance = async () =>
    (await horizon.loadAccount(pub)).balances.find(
      (b) =>
        "asset_issuer" in b &&
        b.asset_issuer === c.issuer &&
        b.asset_code === "USDC",
    );
  progress("Checking your Testnet account");
  let line = await balance().catch(async (e) => {
    if (e.response?.status !== 404 && e.name !== "NotFoundError") throw e;
    await api("wallet/create", { pub, session });
    return undefined;
  });
  if (!line) {
    progress("Approve the test USDC trustline");
    await submit(await build(S.Operation.changeTrust({ asset })));
  }
  if (units(line?.balance) < required) {
    progress("Funding test USDC");
    await api("wallet/mint", { pub, session });
    for (let i = 0; i < 6; i++) {
      line = await balance();
      if (units(line?.balance) >= required) break;
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  if (units(line?.balance) < required)
    throw Error("Insufficient test USDC in this account.");
  progress("Checking the payment split");
  const r = await rpc.simulateTransaction(
    await build(contract.call("get_order", arg)),
  );
  if (!S.rpc.Api.isSimulationSuccess(r) || !r.result)
    throw Error("Couldn’t verify this order.");
  const o = S.scValToNative(r.result.retval);
  const expected: Pick<Payout, "account" | "amount">[] = order.plan
    ?.payouts ?? [
    { account: c.workshop, amount: "60000000" },
    { account: c.artist, amount: "20000000" },
    { account: c.shop, amount: "120000000" },
  ];
  const actual = o.payouts ?? [
    [o.rules.workshop, o.fixed],
    [o.rules.artist, o.royalty],
    [o.rules.shop, o.rest],
  ];
  if (
    o.state !== "Open" ||
    o.total !== required ||
    Number(o.hold ?? 90) !== order.hold ||
    !!o.delivery !== order.delivery ||
    o.rules.shop !== c.shop ||
    o.rules.asset !== asset.contractId(net) ||
    actual.length !== expected.length ||
    expected.some(
      (p, i) => actual[i][0] !== p.account || actual[i][1] !== BigInt(p.amount),
    )
  )
    throw Error(
      "The order details don’t match or the order is already closed.",
    );
  progress("Confirming payment");
  await submit(
    await rpc.prepareTransaction(
      await build(contract.call("pay", arg, new S.Address(pub).toScVal())),
    ),
  );
}

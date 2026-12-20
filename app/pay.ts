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
export async function purchase(id: string, progress: (s: string) => void, token: string) {
  const S = await import("@stellar/stellar-sdk");
  const c = await api("config");
  const rpc = new S.rpc.Server("https://soroban-testnet.stellar.org");
  const net = S.Networks.TESTNET;
  const key = sessionStorage.secret
    ? S.Keypair.fromSecret(sessionStorage.secret)
    : S.Keypair.random();
  sessionStorage.secret = key.secret();
  const pub = key.publicKey(),
    session = (sessionStorage.session ||= random());
  const asset = new S.Asset("USDC", c.issuer);
  const order = await api("orders/" + id, undefined, token);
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
    tx.sign(key);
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
  if (!sessionStorage.ready) {
    progress("Setting up your test account");
    await api("wallet/create", { pub, session });
    progress("Authorizing test USDC");
    await submit(await build(S.Operation.changeTrust({ asset })));
    progress("Funding your test account");
    await api("wallet/mint", { pub, session });
    sessionStorage.ready = "1";
  }
  progress("Checking the payment split");
  const account = await new S.Horizon.Server(
    "https://horizon-testnet.stellar.org",
  ).loadAccount(pub);
  if (
    !account.balances.some(
      (b) =>
        "asset_issuer" in b &&
        b.asset_issuer === c.issuer &&
        b.asset_code === "USDC" &&
        Number(b.balance) >= 20,
    )
  )
    throw Error("Insufficient funds. Start a new demo session.");
  const r = await rpc.simulateTransaction(
    await build(contract.call("get_order", arg)),
  );
  if (!S.rpc.Api.isSimulationSuccess(r) || !r.result)
    throw Error("Couldn’t verify this order.");
  const o = S.scValToNative(r.result.retval);
  if (
    o.state !== "Open" ||
    o.total !== 200000000n ||
    o.fixed !== 60000000n ||
    o.royalty !== 20000000n ||
    o.rest !== 120000000n ||
    o.rules.asset !== asset.contractId(net) ||
    ["workshop", "artist", "shop"].some((k) => o.rules[k] !== c[k])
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

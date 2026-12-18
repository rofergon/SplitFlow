import { roles, keys, asset, send, client, address, net, sleep } from "./chain";
import { Keypair, Operation as O, Address } from "@stellar/stellar-sdk";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
if (!fs.existsSync(".env")) {
  const secret = () => randomBytes(32).toString("hex");
  fs.writeFileSync(
    ".env",
    roles.map((k) => k + "=" + Keypair.random().secret()).join("\n") +
      "\nHMAC_KEY=" +
      secret() +
      "\nPOSTGRES_PASSWORD=" +
      secret() +
      "\nMYSQL_PASSWORD=" +
      secret() +
      "\n",
  );
  fs.appendFileSync(
    ".env",
    "WP_PASSWORD=" +
      secret() +
      "\nWEBHOOK=http://127.0.0.1:8097/?wc-api=splitflow\nSTORE_URL=http://localhost:8097\n",
  );
  process.loadEnvFile();
}
const [shop, artist, work, issuer, worker, buyer] = keys();
const pub = shop.publicKey();
async function exists(p: string) {
  try {
    await client.getAccount(p);
    return true;
  } catch {
    return false;
  }
}
if (!(await exists(pub))) {
  console.log("Friendbot", pub);
  const r = await fetch("https://friendbot.stellar.org/?addr=" + pub);
  if (!r.ok) throw Error(await r.text());
  await sleep(2000);
}
if (!(await exists(worker.publicKey()))) {
  const ops = keys()
    .slice(1)
    .map((k) =>
      O.createAccount({ destination: k.publicKey(), startingBalance: "100" }),
    );
  ops.push(
    ...[shop, artist, work, buyer].map((k) =>
      O.changeTrust({ asset: asset(), source: k.publicKey() }),
    ),
    O.payment({
      source: issuer.publicKey(),
      destination: buyer.publicKey(),
      asset: asset(),
      amount: "1000",
    }),
  );
  console.log(await send(shop, ops, false, [artist, work, buyer, issuer]));
}
if (!process.env.SAC) {
  console.log(
    await send(shop, [O.createStellarAssetContract({ asset: asset() })]),
  );
  fs.appendFileSync(".env", "SAC=" + asset().contractId(net) + "\n");
}
if (!process.env.CONTRACT) {
  const wasm = fs.readFileSync(
    "contract/target/wasm32v1-none/release/splitflow.wasm",
  );
  const { result: wasmHash } = await send(shop, [
    O.uploadContractWasm({ wasm }),
  ]);
  const r = await send(shop, [
    O.createCustomContract({
      address: new Address(pub),
      wasmHash,
      constructorArgs: [
        pub,
        artist.publicKey(),
        work.publicKey(),
        asset().contractId(net),
      ].map(address),
    }),
  ]);
  console.log(r);
  fs.appendFileSync(".env", "CONTRACT=" + r.result + "\n");
}

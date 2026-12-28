import { roles, keys, asset, send, client, address, net, sleep } from "./chain";
import { Keypair, Operation as O, Address } from "@stellar/stellar-sdk";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const envFile = process.env.DOTENV_CONFIG_PATH || ".env";
if (
  !/^\.env(?:\.[a-z][a-z0-9-]{0,31})?$/.test(envFile) ||
  envFile === ".env.example"
)
  throw Error("Invalid store environment file");
if (!fs.existsSync(envFile)) {
  const secret = () => randomBytes(32).toString("hex");
  fs.writeFileSync(
    envFile,
    [
      ...roles.map((k) => k + "=" + Keypair.random().secret()),
      "HMAC_KEY=" + secret(),
      "SIMULATION_KEY=" + secret(),
      "POSTGRES_PASSWORD=" + secret(),
      "MYSQL_PASSWORD=" + secret(),
      "WP_PASSWORD=" + secret(),
      "WEBHOOK=http://127.0.0.1:8097/?wc-api=splitflow",
      "STORE_URL=http://localhost:8097",
      "ORIGIN=http://localhost:3000",
      "",
    ].join("\n"),
    { mode: 0o600, flag: "wx" },
  );
  process.loadEnvFile(envFile);
}
const missing = roles.filter((role) => !process.env[role]);
if (missing.length)
  throw Error(
    "Missing .env keys: " +
      missing.join(", ") +
      ". Restore your .env or move an unused template aside and retry.",
  );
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
  fs.appendFileSync(envFile, "SAC=" + asset().contractId(net) + "\n");
}
if (
  !process.env.TIMED_CONTRACT &&
  (!process.env.SPLIT_CONTRACT || process.argv.includes("--timed"))
) {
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
      constructorArgs: [pub, asset().contractId(net)].map(address),
    }),
  ]);
  console.log(r);
  const env = fs.readFileSync(envFile, "utf8");
  const line = "TIMED_CONTRACT=" + r.result;
  if (/^TIMED_CONTRACT=[ \t]*\r?$/m.test(env))
    fs.writeFileSync(envFile, env.replace(/^TIMED_CONTRACT=[ \t]*\r?$/m, line));
  else fs.appendFileSync(envFile, "\n" + line + "\n");
}

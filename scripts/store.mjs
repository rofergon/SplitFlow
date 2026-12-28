// A merchant owns one isolated Compose project, environment and contract.
// Configuration is local. Only the explicit setup command contacts Testnet.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
const [action, name, checkout, shop, slot] = process.argv.slice(2);
if (
  !name ||
  !/^[a-z][a-z0-9-]{0,31}$/.test(name) ||
  ["example", "local", "test", "production", "development"].includes(name)
) {
  throw Error(
    "Choose a unique store name, e.g. npm run store -- init north pay.example.org shop.example.org 1",
  );
}
const file = ".env." + name;
const project = "splitflow-" + name;
const env = { ...process.env };
function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const host =
  /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
if (action === "init") {
  if (
    !host.test(checkout) ||
    !host.test(shop) ||
    checkout === shop ||
    !/^([1-9]|[1-9]\d)$/.test(slot)
  )
    throw Error(
      "Use two distinct lowercase hostnames and a port slot from 1 through 99.",
    );
  const config = {
    SPLITFLOW_ENV: file,
    COMPOSE_PROJECT_NAME: project,
    ORIGIN: "https://" + checkout,
    STORE_URL: "https://" + shop,
    SHOP_HOST: shop,
    CHECKOUT_HOST: checkout,
    WEBHOOK: "http://shop/?wc-api=splitflow",
    PG_BIND_PORT: 55000 + Number(slot),
    WP_BIND_PORT: 8100 + Number(slot),
    HTTP_BIND_PORT: 18000 + Number(slot),
    HTTPS_BIND_PORT: 19000 + Number(slot),
  };
  for (const role of [
    "SHOP",
    "ARTIST",
    "WORKSHOP",
    "ISSUER",
    "WORKER",
    "BUYER",
  ])
    config[role] = Keypair.random().secret();
  for (const key of [
    "HMAC_KEY",
    "SIMULATION_KEY",
    "MYSQL_PASSWORD",
    "POSTGRES_PASSWORD",
    "WP_PASSWORD",
  ])
    config[key] = randomBytes(32).toString("hex");
  writeFileSync(
    file,
    Object.entries(config)
      .map(([k, v]) => k + "=" + v + "\n")
      .join(""),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created", file, "for", project);
} else {
  if (!existsSync(file)) throw Error("Missing " + file);
  const config = parseEnv(readFileSync(file, "utf8"));
  if (config.SPLITFLOW_ENV !== file || config.COMPOSE_PROJECT_NAME !== project)
    throw Error("Store profile mismatch");
  for (const key of [
    "CONTRACT",
    "TIMED_CONTRACT",
    "SPLIT_CONTRACT",
    "SAC",
    "API_URL",
    "DB_HOST",
    "SHOP_API",
  ])
    delete env[key];
  Object.assign(env, config, { DOTENV_CONFIG_PATH: file });
  const compose = [
    "compose",
    "--env-file",
    file,
    "-p",
    project,
    "-f",
    "compose.yaml",
    "-f",
    "deploy.yaml",
  ];
  if (action === "setup") {
    run("rustup", ["target", "add", "wasm32v1-none"]);
    run("cargo", [
      "build",
      "--manifest-path",
      "contract/Cargo.toml",
      "--target",
      "wasm32v1-none",
      "--release",
      "--locked",
    ]);
    run(process.execPath, ["--import", "tsx", "server/setup.ts", "--timed"]);
  } else if (action === "up") {
    if (!config.TIMED_CONTRACT) throw Error("Run setup for this store first.");
    run("docker", [...compose, "up", "-d", "--build", "--wait"]);
    run("docker", [
      ...compose,
      "run",
      "--rm",
      "cli",
      "sh",
      "wp-content/plugins/splitflow/install.sh",
    ]);
  } else if (action === "check")
    run("docker", [...compose, "config", "--quiet"]);
  else if (action === "stop" || action === "ps")
    run("docker", [...compose, action]);
  else throw Error("Use init, check, setup, up, ps or stop.");
}

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

function run(command: string, ...args: string[]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error([command, ...args].join(" ") + " failed.");
}

const children: ChildProcess[] = [];
let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
}
function start(...args: string[]) {
  const child = spawn(process.execPath, args, { stdio: "inherit" });
  children.push(child);
  child.once("exit", (code) => {
    if (!stopping) console.error(args.join(" ") + " stopped.");
    stop(code ?? 1);
  });
}

function local() {
  console.log(
    "Checking Docker. Make sure Docker Desktop or Docker Engine is running.",
  );
  run("docker", "version", "--format", "{{.Server.Version}}");
  run("docker", "compose", "version");
  const env = existsSync(".env")
    ? parseEnv(readFileSync(".env", "utf8"))
    : null;
  if (env && !env.SHOP)
    throw Error(
      "Missing SHOP in .env. Restore your keys or move the unused template aside. Setup creates .env for you.",
    );
  if (!env?.SPLIT_CONTRACT && !env?.TIMED_CONTRACT) {
    console.log("Building the contract and setting up Stellar Testnet…");
    run("rustup", "target", "add", "wasm32v1-none");
    run(
      "cargo",
      "build",
      "--manifest-path",
      "contract/Cargo.toml",
      "--target",
      "wasm32v1-none",
      "--release",
      "--locked",
    );
    run(process.execPath, "--import", "tsx", "server/setup.ts");
  }
  run("docker", "compose", "up", "-d", "--wait", "db", "shop");
  process.on("SIGINT", () => stop(0));
  process.on("SIGTERM", () => stop(0));
  start("--import", "tsx", "server/api.ts");
  // Probe from WordPress so this also checks Docker's route to the host.
  console.log(
    "Checking the store connection to the SplitFlow API on port 3401…",
  );
  run(
    "docker",
    "compose",
    "exec",
    "-T",
    "shop",
    "sh",
    "-c",
    'curl -fs --retry 15 --retry-delay 1 --retry-all-errors --max-time 5 --retry-max-time 30 -o /dev/null "$API_URL/config"',
  );
  run(
    "docker",
    "compose",
    "run",
    "--rm",
    "cli",
    "sh",
    "wp-content/plugins/splitflow/install.sh",
  );
  start("--import", "tsx", "server/worker.ts");
  start(
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "--port",
    "3000",
  );
  console.log("Store: http://localhost:8097   Checkout: http://localhost:3000");
  console.log(
    "Keep this terminal open. Press Ctrl+C to stop Node, then docker compose stop to stop the containers.",
  );
}

try {
  local();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  stop(1);
}

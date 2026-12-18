# SplitFlow · Tinta Raíz

A buyer pays 20 test USDC on Stellar Testnet. The contract holds the payment for 90 seconds. The merchant can issue a full refund to the original payer during this window. Once it closes, anyone can trigger a single atomic transaction that pays 6 USDC to the workshop, 2 to the illustrator and 12 to the merchant.

The demo uses the USDC asset code with a [custom test issuer](https://stellar.expert/explorer/testnet/account/GDV647WWKNEKMUGTELBEPHF7FMFCLBZAHUFDTXXKR2R3R2QTGOYAFWWC). These tokens have no monetary value and are independent of Circle. Use fictional details and dedicated Testnet accounts.

[Read the technical proposal](SplitFlow-EN.pdf)

## Judge walkthrough

1. Open [checkout](http://localhost:3000) and select **Pay 20 USDC**. Your browser creates a temporary account for this tab. The first purchase establishes a trustline and funds the account with 100 test USDC.
2. Select **Request a refund** before the countdown ends. Open the receipt and inspect the transaction. Events can take a few seconds to appear.
3. Select **New order**, pay again and wait 90 seconds plus ledger confirmation. The worker continues even if you close the tab. Keep your private URL to access the receipt for one hour.
4. To test the integration, open [WooCommerce](http://localhost:8097), add the Horizon T-shirt to the cart and select SplitFlow at classic checkout. The store records the payment after confirming the event. For these orders, issue refunds through WooCommerce admin using the local username `demo` and the `WP_PASSWORD` value in `.env`.

### Testnet evidence

[Soroban contract](https://stellar.expert/explorer/testnet/contract/CB2TKFVRVVMDXFO2Z4OUIBKFLEPCMEHAYGTNFXDNFHBUROCZTXUIFMDB) · [Deployment](https://stellar.expert/explorer/testnet/tx/91b670f1e225bbf2de99eaf68b940c3115870e9d0652d3a272af34017d14eb86)

| Order | Payment | Outcome | Balances for buyer, workshop, illustrator and merchant |
|---|---|---|---|
| ffc00713c19f8426a1f9b0537be39ba7 | [20](https://stellar.expert/explorer/testnet/tx/33ec5b119f9603d02d83a5db5fe0dfa472066529ae83bb18603ac6c589e26f23) | [Refund](https://stellar.expert/explorer/testnet/tx/9dc29a8c49947a133db8f97bb769fceefcf4fe6521ef173fd4a2e75277e690eb) | 1000 / 0 / 0 / 0, unchanged |
| 5affbf0daf12e9d22f82831defd72f90 | [20](https://stellar.expert/explorer/testnet/tx/cb008cd9bd09c700e7b210e9d48315984684167bf7c9c942c58ac68df7ec0ac5) | [Payout](https://stellar.expert/explorer/testnet/tx/e55dd4d43a7d8c7252523d81e2f39e41d1f7741af53c98ad5b25dfa662f09536) | 980 / 6 / 2 / 12 |
| WooCommerce 13 | [20](https://stellar.expert/explorer/testnet/tx/4a762fd0266151cec65073834135d16f3942d6694f3d907b2955df326e3738f8) | [Worker](https://stellar.expert/explorer/testnet/tx/ab9344f9959234ee7fe82aa50339ad0abd46f662107dc0a3a83af4395cd77589) | Duplicate notification handled, replayed signature rejected |

These balances exclude XLM fees. Testnet may reset.

## Local setup

Use Node 24, Rust with rustup, Docker Compose and a connection to Testnet. In PowerShell, use npm.cmd if local policy blocks npm.ps1. Start with a fresh clone and let setup create .env.

```sh
npm ci
rustup target add wasm32v1-none
cargo build --manifest-path contract/Cargo.toml --target wasm32v1-none --release --locked
npm run setup
docker compose up -d db shop
docker compose run --rm cli sh wp-content/plugins/splitflow/install.sh
```

Wait for MariaDB and WordPress to start before running the last command. Setup uses Friendbot and creates local test keys, recipient accounts, the asset and the contract. Keep .env private. If you already have a deployment, preserve .env and the volumes. On Docker Desktop the plugin reaches the host at host.docker.internal. Run each command below in its own terminal.

```sh
npm run api
npm run worker
npm run dev
```

## Testing and reconciliation

- `npm test` transfers test funds and compares balances. Run it without concurrent purchases. It checks duplicate payments, premature payouts and repeated attempts to close an order.
- `node server/demo.mjs` records both outcomes in Chrome. It requires Chrome and Playwright’s ffmpeg component.
- `docker compose run --rm cli php -d memory_limit=512M /usr/local/bin/wp eval-file wp-content/plugins/splitflow/test.php` creates an order and repeats registration. Then `npx tsx server/woo-test.ts` pays the most recent open WooCommerce order and tests the webhook. Use this only in the isolated test store.
- `npx tsx server/audit.ts` compares contract funds with known on-chain orders and lists pending notifications. Run it while payments are idle for a consistent reading. Reconcile any surplus manually.
- `npx tsc --noEmit` and `npm run build` check TypeScript and build Next.js.

## Operations

Checkout verifies the rules through RPC and signs locally. Orders expire after 30 minutes if unpaid. The URL fragment contains a temporary token that the browser sends as a Bearer token. WooCommerce signs the timestamp, nonce and body using HMAC. The Hono API on port 3401 serializes merchant operations. Run one instance of each process. The worker writes events and notifications in one PostgreSQL transaction, resumes from its cursor and retries deliveries. The orders table mirrors chain state. The contract controls amounts and destinations.

On a fresh VPS, generate the keys and contract as above. Set CHECKOUT_HOST and SHOP_HOST to two domains pointing to the server. Set ORIGIN and STORE_URL to their corresponding HTTPS URLs without trailing slashes. Run `docker compose -f compose.yaml -f deploy.yaml up -d --build`, then run the WooCommerce installer with both Compose files. Caddy exposes ports 80 and 443. Back up the pg, mysql and wp volumes and .env. Public VPS deployment still needs validation.

## Limitations

The demo supports one virtual product, one store and full refunds. WooCommerce uses a nominal price of 20 without currency conversion. The private direct checkout link allows refunds only to the original payer. Closing the tab discards the temporary key. The contract extends storage TTL on writes. Remaining tests cover restoration, history recovery beyond RPC retention, alerts, concurrent load and the exact expiry boundary. A revoked trustline can block all three payouts. This prototype has not been audited for real funds.

The project code uses the ISC license.

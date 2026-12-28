# SplitFlow · Testnet operator guide

[Project overview](README.md) · [Tests](#testing-and-reconciliation) · [Deployment](#operations) · [On-chain evidence](#testnet-evidence) · [Limitations](#limitations)

## Local installation

Install Git, Node.js 24 with npm, Rust stable via rustup and Docker with Compose v2 or newer. Start Docker Desktop or Docker Engine with Linux containers. Keep an internet connection for downloads and Stellar Testnet. On Windows, Rust also needs the Visual Studio C++ build tools.

### 1. Clone and start

Run these commands in **one terminal**. If you already cloned the repo, start with `npm ci` in the project folder.

```sh
git clone https://github.com/rofergon/SplitFlow.git
cd SplitFlow
npm ci
npm run local
```

If PowerShell blocks `npm.ps1`, use `npm.cmd ci` and `npm.cmd run local`.

**Leave `.env.example` as a reference.** On the first run, SplitFlow builds the contract, creates a private `.env`, funds test accounts through Friendbot and deploys to Testnet. It starts PostgreSQL, MariaDB and WordPress, installs WooCommerce and the gateway, adds the T-shirt and runs the API, worker and checkout. This can take several minutes.

### 2. Open the demo

Keep the terminal open. Once Next.js reports **Ready**, choose a page.

| Page | What to check |
| --- | --- |
| [WooCommerce store](http://localhost:8097) | The shop lists **Horizon T-shirt** for 20 USDC. |
| [Standalone checkout](http://localhost:3000/checkout) | The payment breakdown shows 6, 2 and 12 USDC. |
| [WordPress admin](http://localhost:8097/wp-admin/) | Sign in as `demo` with the value of `WP_PASSWORD` in your local `.env`. |

### 3. Stop or restart

Press **Ctrl+C** to stop the API, worker and checkout. Run `docker compose stop` to stop the store and databases. To start everything again, run **`npm run local`**. Keep `.env` and the Docker volumes together. Deleting volumes removes local orders and store data.

## Try WooCommerce

1. In the [store](http://localhost:8097), select **Add to cart** and then **Checkout**. Keep the fictional billing details. The installer configures classic checkout and the **SplitFlow · Stellar Testnet** gateway.
2. Select **Place order**. On the SplitFlow page, pay the displayed 20 USDC. The first payment creates a temporary account for the tab and funds it with 100 test USDC.
3. Look for **Payment on hold**. In **WooCommerce → Orders**, the order should change from pending payment to processing after the worker confirms the payment. This can take a few seconds.
4. To test a refund, sign in to admin **before paying**. Open the paid order, click **Refund**, enter the full 20 and submit the refund **via SplitFlow** within 90 seconds. A manual WooCommerce refund does not send tokens back. Otherwise, leave the worker running for the automatic payout.

The sample product `SF-01` costs 20 test USDC. [Configure other products and recipients](docs/SPLITFLOW-V2.md) in the classic product editor. WooCommerce uses USD internally and displays USDC in this demo store. There is no currency conversion. Use the included, isolated store because the plugin changes checkout fields and currency labels.

## Try the standalone checkout

Open [checkout](http://localhost:3000/checkout), select **Try the demo** if prompted, then **Pay 20 USDC** and **Request a refund** before the countdown ends. Select **New order**, pay again and wait 90 seconds plus ledger confirmation. Open **View Stellar receipt** to inspect the transactions. The worker keeps running if you close the tab. Keep the checkout URL private. Its bearer token grants access for one hour. My account stores up to 40 read-only receipts for up to 35 days.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Docker cannot connect or a port is busy | Start Docker and check `docker compose version`. Free ports `3000`, `3401`, `8097` and `55439`. Run only one local instance. |
| Missing keys in `.env` | For a new install, move an unused template aside. For an existing install, restore the original `.env` from backup. |
| Rust build fails on Windows | Check `rustup show` and install the C++ build tools with a Windows SDK. Reopen the terminal. |
| Friendbot, Testnet or a download times out | Check connectivity, keep `.env` and retry `npm run local`. |
| The gateway is missing | Check every product has a valid split or use the default Horizon T-shirt alone and the checkout page uses `[woocommerce_checkout]`. Restart with `npm run local` to check plugin activation. |
| Orders stay pending | Keep the worker running. Check [API configuration](http://localhost:3000/api/config), `docker compose ps` and the terminal logs. The store must reach the host on port 3401. |

## V3 operations

New local setups write TIMED_CONTRACT. To upgrade an existing v2 installation, keep the original keys, databases and both previous contract IDs. Build the current Wasm, stop writes and run `npm run setup -- --timed` once. This publishes a new Testnet instance. Restart the API, worker and checkout, and verify that /api/config returns timed=true.

Open **WooCommerce → SplitFlow → Open dashboard** to get a one-hour session. Partner links are scoped to a wallet, expire in 24 hours and can be revoked. Treat links as credentials. Anonymous visits show sample data. The dashboard displays net amounts from WooCommerce and SDK sales. Browser simulations stay separate.

Choose 90 seconds, one day, a week or delivery under **WooCommerce → Settings → Payments → SplitFlow**. For delivery orders, confirm delivery in the order actions to release after 90 seconds, capped at 30 days from payment. Partial refunds reduce all shares proportionally. The shop receives any rounding remainder. For a failed settlement, check the recipients' trustlines. After 24 hours past the deadline the store can request a full return of the remaining balance if the contract still holds it.

For isolated merchant deployments use a distinct environment, project, pair of domains, port slot, keys and volumes for each store. See the [profile commands](docs/SPLITFLOW-V3.md#multiple-stores).

## Testing and reconciliation

- `npm run check` runs TypeScript and offline tests. `npm run test:ui` checks the running frontend with Chrome. `npm run test:portal` checks the signed WordPress session and partner visibility.
- `npm run test:checkout` pays and refunds a simulated order. `npm run test:v3` pays an SDK order, repeats a cumulative partial refund, confirms delivery and verifies settlement balances. Run these separately against the isolated Testnet stack. `npm run test:woo -- --partial` also exercises the WooCommerce refund gateway.

- `npm run test:woo` in a second terminal creates its own WooCommerce order, registers it twice and pays 20 test USDC. It checks worker delivery, duplicate notifications, signature replay rejection and the transaction ID in WooCommerce. Use the isolated demo store and leave `npm run local` running.
- `npm test` transfers test funds and compares balances. Run it without concurrent purchases. It checks duplicate payments, premature payouts and repeated attempts to close an order.
- `node server/demo.mjs` records both outcomes in Chrome. It requires Chrome and Playwright’s ffmpeg component.
- `npx tsx server/audit.ts` compares contract funds with known on-chain orders and lists pending notifications. Run it while payments are idle for a consistent reading. Reconcile any surplus manually.
- `npx tsc --noEmit` and `npm run build` check TypeScript and build Next.js.

## Operations

Checkout verifies the rules through RPC and signs locally. Orders expire after 30 minutes if unpaid. The URL fragment contains a temporary token that the browser sends as a Bearer token. WooCommerce signs the timestamp, nonce and body using HMAC. The Hono API on port 3401 serializes merchant operations. Run one instance of each process. The worker writes events and notifications in one PostgreSQL transaction, resumes from its cursor and retries deliveries. The orders table mirrors chain state. The contract controls amounts and destinations.

### Manual setup and VPS deployment

For a fresh deployment, install the same prerequisites and run the following from the repo root. Skip this section for local use.

```sh
npm ci
rustup target add wasm32v1-none
cargo build --manifest-path contract/Cargo.toml --target wasm32v1-none --release --locked
npm run setup
```

Set `CHECKOUT_HOST` and `SHOP_HOST` in `.env` to the two domains pointing to your server. Set `ORIGIN` and `STORE_URL` to their respective HTTPS URLs without trailing slashes. Allow Caddy to use ports 80 and 443.

```sh
docker compose -f compose.yaml -f deploy.yaml up -d --build --wait
docker compose -f compose.yaml -f deploy.yaml run --rm cli sh wp-content/plugins/splitflow/install.sh
```

These commands assume a fresh installation. Before an upgrade, back up both databases, WordPress files, the current application image and `.env`. Preserve the existing shop and its plugin settings. Use the existing proxy configuration on a shared VPS. Deploy the API, worker and checkout together, then verify the active contract, store checkout and dashboard access. Run `npx tsx server/audit.ts` in the API container to reconcile existing orders.

## Testnet evidence

### Local v3 evidence

On December 25, 2026 the local checkout used [v3 on Stellar Testnet](https://stellar.expert/explorer/testnet/contract/CBXE3W2JPN76HABGQ7EW6PSCCPHBBGHU4ST7EBOS52KAAC7YMJEJCLTS). The [deployment](https://stellar.expert/explorer/testnet/tx/6cced883195ecadac8a6975e8590f464dafcb65dde6d855884dd134ac96ebec7) matched the local release Wasm, SHA-256 `4428a025c455c6959efe2eb455638d899e0eb7b6ac04e321b6d347904964d7b3`. Local WooCommerce order 15 has a [payment](https://stellar.expert/explorer/testnet/tx/7d8531a6e632a5776762dafd0e77dc19b9d1dcdf7a8ff1f897d01da505c13bea), [partial refund](https://stellar.expert/explorer/testnet/tx/5db8990f615480c0a7b625c6ed5e1f5d94d892ff5af18e9b961dcc50f36d432f) and [settlement](https://stellar.expert/explorer/testnet/tx/7420436abb17f52ed420fcadea3f80a596d12f665ef0e7391f5bb21cbd7b7741).

### Hosted contract

The [live configuration](https://splitflow.saritudev.com/api/config) uses a [dedicated v3 contract](https://stellar.expert/explorer/testnet/contract/CDSLJYXXWLDWVX6IGUB3SSKNKZZBNIDK4IE44ABBLOSG6HR2OI5PQ2SO) on Stellar Testnet. The [deployment transaction](https://stellar.expert/explorer/testnet/tx/5999de9b565c2b80b2073f3b15e62ca446b8643a119ed4d68d1a3339c0ea2ad8) succeeded on December 25, 2026 UTC in ledger 6442969. The hosted Wasm matched the tested v3 release byte for byte, with SHA-256 `4428a025c455c6959efe2eb455638d899e0eb7b6ac04e321b6d347904964d7b3`. The hosted store kept its issuer, merchant, previous contract IDs and 25 existing orders.

A [simulator](https://splitflow.saritudev.com/demo) test used two shirts and a 10% discount. The [36 USDC test payment](https://stellar.expert/explorer/testnet/tx/c69d6f474b05a6d0d9f59a1e160e9e3543eca086bac2cb7dab0fd7db94e1d378) and [full refund](https://stellar.expert/explorer/testnet/tx/2e24988d20b8b563f7a3d77dcb1bb291ac94a7d8c3a60657811af4e2a3d7f3e6) both succeeded. The receipt reopened with read-only access. The reconciliation check found no outstanding balances or pending WooCommerce notifications.

### Previous hosted v2 contract

Earlier orders used [the v2 contract](https://stellar.expert/explorer/testnet/contract/CB4JW2UNTLKCF6PYKKH3FKYCLAH7EOOLV7EFIBCUZ3MAJ4PSNFCFJW6B) with its original public issuer. [Deployment transaction](https://stellar.expert/explorer/testnet/tx/86eaf4cb6e8ff2e7106610c1d0f11d77c2326236f99aea88aa650214628f8360).

WooCommerce test order **16** corresponds to SplitFlow **#29B93CD8**. Follow [order creation](https://stellar.expert/explorer/testnet/tx/546de91065bd229c3cbc788205838a7f0332e7407d488c1e3234468b2b6211cb), [payment](https://stellar.expert/explorer/testnet/tx/b0343c566094452a96cbaca6a9f01211da16a51270b12b52c37acb772985598d) and [settlement](https://stellar.expert/explorer/testnet/tx/33518128f5d63d265bbbb8a966a42b88575fc498ff96618b319ee65dea9b8c20) in Stellar Expert. Ledger 6375133 records credits of 6, 2 and 12 test USDC.

The public and local Testnet instances use separate merchant keys. On 22 December 2026 UTC, both v2 Wasm files matched the v2 release build byte for byte. Its SHA-256 is `e7962c956effcb72e31795d876e7d967d5ac2ddd7e59d7729ea7341da6c923a1`. This release was built with Cargo. The earlier GitHub attestation applies only to the previous build.

Keep CONTRACT as the legacy fallback for old orders. Keep SPLIT_CONTRACT for v2 and set TIMED_CONTRACT for v3. Retain the old issuer and merchant keys until earlier orders are reconciled. Tinta Raíz requires a dedicated SIMULATION_KEY shared only with its WordPress server. See the [v2 guide](docs/SPLITFLOW-V2.md).

### Earlier Testnet examples

These examples use the [original demo issuer](https://stellar.expert/explorer/testnet/account/GDV647WWKNEKMUGTELBEPHF7FMFCLBZAHUFDTXXKR2R3R2QTGOYAFWWC). Your installation generates different addresses.

[Soroban contract](https://stellar.expert/explorer/testnet/contract/CB2TKFVRVVMDXFO2Z4OUIBKFLEPCMEHAYGTNFXDNFHBUROCZTXUIFMDB) · [Deployment](https://stellar.expert/explorer/testnet/tx/91b670f1e225bbf2de99eaf68b940c3115870e9d0652d3a272af34017d14eb86)

| Order | Payment | Outcome | Balances for buyer, workshop, illustrator and merchant |
|---|---|---|---|
| ffc00713c19f8426a1f9b0537be39ba7 | [20](https://stellar.expert/explorer/testnet/tx/33ec5b119f9603d02d83a5db5fe0dfa472066529ae83bb18603ac6c589e26f23) | [Refund](https://stellar.expert/explorer/testnet/tx/9dc29a8c49947a133db8f97bb769fceefcf4fe6521ef173fd4a2e75277e690eb) | 1000 / 0 / 0 / 0, unchanged |
| 5affbf0daf12e9d22f82831defd72f90 | [20](https://stellar.expert/explorer/testnet/tx/cb008cd9bd09c700e7b210e9d48315984684167bf7c9c942c58ac68df7ec0ac5) | [Payout](https://stellar.expert/explorer/testnet/tx/e55dd4d43a7d8c7252523d81e2f39e41d1f7741af53c98ad5b25dfa662f09536) | 980 / 6 / 2 / 12 |
| WooCommerce 13 | [20](https://stellar.expert/explorer/testnet/tx/4a762fd0266151cec65073834135d16f3942d6694f3d907b2955df326e3738f8) | [Worker](https://stellar.expert/explorer/testnet/tx/ab9344f9959234ee7fe82aa50339ad0abd46f662107dc0a3a83af4395cd77589) | Duplicate notification handled, replayed signature rejected |

These balances exclude XLM fees. Testnet may reset.

## Limitations

Older contracts support full refunds only. V3 supports proportional partial refunds. USD amounts map directly to test USDC without currency conversion. The private direct checkout link allows refunds only to the original payer. Closing the tab discards the temporary key. The contract extends storage TTL on writes. Remaining tests cover restoration, history recovery beyond RPC retention, alerts, concurrent load and long outages. A revoked trustline can block all payouts. This prototype has not been audited for real funds.

The project code uses the ISC license.

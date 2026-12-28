# SplitFlow v3 on Stellar Testnet

SplitFlow uses test tokens from a demo issuer. The demo stores do not process real sales or ship products. Use fictional details and keep personal information out of SDK references.

## Explore the local installation

Start Docker Desktop. Run `npm ci` in the project directory to install dependencies, then `npm run local` to start the services.

| Page | What you can do |
| --- | --- |
| [Home](http://localhost:3000/) | See how a payment reaches the workshop, illustrator and store. |
| [Simulator](http://localhost:3000/demo) | Change the price, quantity, discount, unit cost and royalty. Only **Pay on Testnet** opens an order on Stellar. |
| [Checkout](http://localhost:3000/checkout) | Pay with a temporary account or Varial on Testnet. Existing links with an order ID after the hash still work. |
| [Dashboard](http://localhost:3000/dashboard) | View sample data. To see your store’s orders, go to [WooCommerce → SplitFlow](http://localhost:8097/wp-admin/admin.php?page=splitflow) and select **Open dashboard**. |
| [Partners](http://localhost:3000/partners) | Explore sample data or use a private invitation to see payouts for one address. |
| [Docs](http://localhost:3000/docs) | Configure products and try the SDK. |

The dashboard includes WooCommerce and SDK sales. It excludes simulations and standalone checkout orders. Net sales include held and settled payments, less refunds. The chart groups orders by creation date in the browser’s time zone. The CSV respects the current filters and contains one row per recipient.

Merchant sessions last one hour. **Invite** creates a private link to one address for 24 hours. Share it only with that partner. **Revoke** invalidates all links for that address. Stellar transactions are public.

At checkout, **My account** saves up to 40 read-only receipts in the browser. Access expires 35 days after order creation. You can clear the local history at any time. The temporary wallet key disappears when you close the tab. A demo payment link permits payment and refunds for one hour. Keep it private.

## Payout rules and refunds

In **Products → Edit → SplitFlow**, enter each recipient’s Testnet address and rate. A fixed cost applies to each unit. A percentage applies to the discounted line total. To offer volume pricing, set a minimum quantity and a replacement rate for the entire line. Leave a positive balance for the store. A cart can include up to nine distinct provider addresses.

Choose a payout schedule under **WooCommerce → Settings → Payments → SplitFlow**. The 90-second, 24-hour and 7-day holds start at payment. For delivery-based payouts, select **SplitFlow · Confirm delivery and release in 90 s** in the paid order’s actions. The contract releases funds 90 seconds after confirmation or 30 days after payment, whichever comes first. The SDK accepts a hold of 90 to 2,592,000 seconds. With `delivery` enabled, the hold sets the maximum wait.

Use **Refund via SplitFlow** during the hold. A manual WooCommerce refund only updates the store’s records. Avoid mixing the two methods. A partial refund reduces every share proportionally, including fixed costs. The contract uses the original split for each calculation and assigns rounding differences to the store. The buyer receives the refund. For example, refunding 5 USDC from a 20 USDC payment changes shares of 6, 2 and 12 to 4.50, 1.50 and 9.

If any transfer fails, the entire payout stays pending. Check the receiving account’s trustline, issuer, authorization and remaining capacity. The worker retries with increasing delays of up to 15 minutes. Once a payout is 24 hours overdue, the merchant can refund the outstanding balance if the payment is still held. The buyer must be able to receive the asset. Confirmed settlement closes the refund window.

## Contracts and compatibility

A fresh installation creates a v3 contract. When upgrading, retain the original keys, contract IDs and databases. Stop the project’s processes while deploying. These commands build the contract and publish an additional Testnet instance if `TIMED_CONTRACT` is missing.

```sh
rustup target add wasm32v1-none
cargo build --manifest-path contract/Cargo.toml --target wasm32v1-none --release --locked
npm run setup -- --timed
npm run local
```

Check the contract ID and `timed: true` in the [local API configuration](http://localhost:3000/api/config). Each order retains its original contract. Keep `CONTRACT` and `SPLIT_CONTRACT` for earlier versions. Configurable schedules, partial refunds and recovery after a 24-hour delay require v3. Unpaid orders expire after 30 minutes. On WooCommerce or SDK retries, the API retains the reference until Stellar confirms expiration.

Run `./scripts/package.ps1` in PowerShell to build both ZIP files. The packager includes the shared rules from `woo/rules.php` in both plugins. Install **SplitFlow-Woo-v3.zip** in the isolated USD demo store. **SplitFlow-TintaRaiz-v3.zip** offers invitation-only simulations on classic checkout. See the [integration guide](SPLITFLOW-V2.md) for server and credential setup.

## Node.js SDK

Import [sdk/index.ts](../sdk/index.ts) on the server. Use each store’s own origin and merchant key. Keep the key out of browser code. Pass a stable, unique reference of up to 72 letters, digits, periods, hyphens or underscores to `create`. Express fixed costs in cents and percentages in basis points. The `cents` field is the line total after discounts.

```ts
import { splitFlow } from "./sdk/index";
const sf = splitFlow(process.env.ORIGIN!, process.env.HMAC_KEY!);
const order = await sf.create("order-104", [{
  product: "Horizon", quantity: 2, cents: 3600,
  rules: [
    { account: workshop, name: "Workshop", kind: "fixed", value: 600, from: 3, tier: 500 },
    { account: artist, name: "Artist", kind: "bps", value: 1000 }
  ]
}], { hold: 86400 });
// Save order.id on the server and redirect the customer to order.url.
const receipt = await sf.status(order.id);
```

The customer signs the payment at checkout. Verify its status before accepting the sale. Only WooCommerce orders trigger plugin notifications.

- `sf.refund(id, 500)` sets the cumulative refund to 5 USDC. Repeating the call leaves the total unchanged. To return another 2 USDC, call `sf.refund(id, 700)`.
- `sf.refund(id)` requests the entire outstanding balance.
- `sf.delivered(id)` confirms delivery for a delivery-based order.
- `sf.dashboard()` returns a merchant dashboard link. Restrict this operation to authenticated merchants.

## Multiple stores

Each store has its own Docker Compose project, Testnet accounts, contract, domains, keys and volumes. Each dashboard covers one store. Choose a unique profile name, two domains and an unused port index from 1 to 99. You can prepare and validate a profile without publishing it.

```sh
npm run store -- init north pay.example.org shop.example.org 1
npm run store -- check north
```

The initializer preserves an existing `.env.north`. Use domains you control and configure routing before starting the project. Profile 1 uses Caddy ports 18001 and 19001 for HTTP and HTTPS. Route external traffic on ports 80 and 443 to the appropriate store by hostname. If your proxy terminates TLS, route each service directly as shown in [Caddyfile](../Caddyfile). The local WordPress and PostgreSQL ports are 8101 and 55001. Keep a private backup of each profile and its volumes.

Run `npm run store -- setup north` to publish the store’s Testnet contract. Start the store with `npm run store -- up north`. Check its status with `npm run store -- ps north` and stop it with `npm run store -- stop north`. Use `npm run local` for the default installation.

## Verification

| Command | Coverage |
| --- | --- |
| `npm run check` | Strict TypeScript checks and unit tests without payments. |
| `cargo test --manifest-path contract/Cargo.toml --locked --lib` | Contract schedules, refunds and balances. |
| `npm run build` | Production build. |
| `npm run test:ui` | English desktop and mobile pages in Chrome with a running frontend. No payments. |
| `npm run test:portal` | Merchant session, partner permissions when orders exist, and logout. |
| `npm run test:dashboard` | Sign-in from the local WordPress demo and a partner invitation when sales exist. |
| `npm run test:checkout` | Testnet purchase, full refund and reopening a read-only receipt in Chrome. |
| `npm run test:woo -- --partial` | Purchase, partial refund, notifications and retries in the demo shop. |
| `npm run test:v3` | Volume pricing, repeated partial refund request, delivery, payout and Testnet balances. Avoid concurrent purchases during this test. |
| `npx tsx server/audit.ts` | Compare balances with outstanding holds and check pending notifications. |

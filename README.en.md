# SplitFlow · WooCommerce split payments on Stellar Testnet

[Architecture and transaction examples](README.md#how-woocommerce-and-stellar-work-together)

A customer pays once through WooCommerce. The merchant can issue a full or partial refund while the Soroban smart contract holds the funds. The default hold lasts 90 seconds.

The local installer sets up a dedicated WooCommerce store, gateway, API, worker and contract on Stellar Testnet. Use fictional details and test tokens only. No existing wallet, API keys or WordPress site are required for local setup.

[Try WooCommerce](https://shop.splitflow.saritudev.com) · [Try standalone checkout](https://splitflow.saritudev.com/checkout) · [Install locally](#1-prepare-your-computer)

Tinta Raíz is an example integration on a real storefront. A simulated 20 USDC purchase allocates 6 to the workshop, a 10% royalty (2) to the illustrator and the remaining 12 to the store. It creates no commercial order.

## From checkout to payout

1. The [WooCommerce plugin](woo/splitflow.php) sends the order to the [SplitFlow API](server/api.ts) and opens checkout. The merchant authorizes order creation on Stellar.
2. The [Rust contract](contract/src/lib.rs) records the payout rules. When the buyer approves the payment, the hold begins. Any refund goes back to the original payer.
3. After the hold, the [worker](server/worker.ts) requests settlement. The contract uses the [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract) to pay all recipients in one transaction. If any transfer fails, the entire transaction rolls back.

Merchants can [set payout rules for each product](docs/SPLITFLOW-V3.md#payout-rules-and-refunds) and pay up to nine providers plus the store. For example, a publisher can pay a printer a fixed amount per book and an author a percentage of each sale.

SplitFlow v3 supports volume pricing, configurable payout windows and a [server SDK](sdk/index.ts). Once the app is running, try the [local simulator](http://localhost:3000/demo) or visit [WooCommerce → SplitFlow](http://localhost:8097/wp-admin/admin.php?page=splitflow) and select **Open dashboard** to review sales, export a CSV or invite partners to view their payouts. The [hosted demo](https://splitflow.saritudev.com/demo) may run a [different contract version](OPERATIONS.md#hosted-contract).

## 1. Prepare your computer

- Install Git, Node.js 24 with npm and stable Rust using rustup.
- Start Docker Desktop or Docker Engine with Linux containers and Docker Compose v2 or later.
- On Windows, install the Visual Studio C++ build tools and the Windows SDK.
- Stay connected to the internet for downloads and Stellar Testnet.

## 2. Install and start in one terminal

```sh
git clone https://github.com/rofergon/SplitFlow.git
cd SplitFlow
npm ci
npm run local
```

If you already cloned the repository, open the project folder and start with `npm ci`. If PowerShell blocks `npm.ps1`, use `npm.cmd ci` and `npm.cmd run local`.

**Let the installer create `.env`.** The `.env.example` file is for reference only. The first run can take several minutes. SplitFlow builds and deploys the contract, creates the test accounts, starts the databases, configures WordPress and WooCommerce, then starts the API, payment worker and checkout.

Wait for Next.js to display **Ready**. Keep the terminal open while you use the demo.

## 3. Try a purchase

Your first payment creates a temporary account in the browser tab and funds it with 100 test USDC. The contract holds each payment for **90 seconds**.

### WooCommerce

1. To test a refund, sign in to [WordPress admin](http://localhost:8097/wp-admin/) **before paying**. Use the username `demo` and the value of `WP_PASSWORD` from your local `.env`. Keep the admin tab open.
2. In the [WooCommerce store](http://localhost:8097), select **Add to cart** for the **Horizon T-shirt**, then select **Proceed to checkout**. Keep the fictional billing details and select **SplitFlow · Stellar Testnet**.
3. Select **Place order**, then pay the displayed 20 USDC. Look for **Payment on hold**. In **WooCommerce → Orders**, the order should change from **Pending payment** to **Processing** within a few seconds.
4. For a refund, open the paid order, select **Refund**, enter the full amount of 20 and confirm **via SplitFlow** before the countdown ends. A manual WooCommerce refund only updates the store records.

To test the automatic payout, let the countdown finish. The worker pays 6 USDC to the workshop, 2 to the illustrator and 12 to the merchant. Confirmation can take a few more seconds.

### Standalone checkout

Open the [standalone checkout](http://localhost:3000/checkout) and select **Try the demo** if prompted, then **Pay 20 USDC**. To test a refund directly from this page, select **Request a refund** during the countdown.

### Optional automated test

Leave the app running and open a second terminal in the project folder. Run `npm run test:woo`. The test creates and pays its own demo order, checks payment notification delivery and verifies that WooCommerce rejects a reused signature.

## 4. Stop or restart

- Press **Ctrl+C** to stop the API, worker and checkout. Run `docker compose stop` to stop the containers too.
- To start everything again, run **`npm run local`**.
- Keep your private `.env` file and Docker volumes. Deleting the volumes removes local orders and store settings.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Docker cannot connect or a port is busy | Start Docker, run `docker compose version` and make sure ports `3000`, `3401`, `8097` and `55439` are free. |
| Keys are missing from `.env` | If you copied the template and have never used the store, move that copy out of the project. For an existing installation, restore your original file. |
| A download or Testnet request times out | Check your connection, keep `.env` and retry `npm run local`. |
| SplitFlow is missing at checkout | Check that every product has a valid split or use the example T-shirt alone and that the classic checkout page uses `[woocommerce_checkout]`. Restart the app. |
| The order stays pending | Check the [API configuration](http://localhost:3000/api/config), run `docker compose ps` and read the terminal logs. WordPress must be able to reach port 3401 on the host. |

Use the isolated demo store included in the project. The plugin changes billing fields and displays USD prices as USDC without currency conversion. See the [operator guide](OPERATIONS.md) for tests, limitations and server deployment.

## Try Tinta Raíz with Varial

For the hosted demo, skip local setup. Use Chrome and the invitation supplied by the organizer.

1. Install [Varial Wallet (formerly Freighter)](https://chromewebstore.google.com/detail/varial-wallet/bcacfldlkkdogcmkkibnjlakofdplcbk). Select your account name, then ⚙️ → **Network** → **Current Network** → **Test Net**. [Stellar setup guide](https://developers.stellar.org/docs/build/guides/freighter/connect-testnet).
2. If you see **Activate your wallet**, check the account and network. Use **Fund with Friendbot** for a new Testnet account. If it already has test XLM, reopen the extension. The dollar display does not show your test XLM balance.
3. Open the invitation in the same browser. On the featured T-shirt page, choose a size and color, add the shirt to your cart and proceed to checkout. No login or billing details are needed.
4. Click **Test with my wallet · Testnet**, then **Sign 20.00 test USDC in wallet**. Connect your Testnet account. If prompted, approve the trustline to receive the demo asset. SplitFlow requests 100 test USDC when setting up the account. There is no need to add the token manually. Review and sign the separate 20 USDC payment.
5. Open the receipt. You can request a full refund for 90 seconds. After that window the worker triggers settlement of 6 USDC to the workshop, 2 to the illustrator and 12 to the merchant.

This configurable simulation leaves the COP cart unpaid and creates no commercial order or shipment. Access lasts two hours per browser. If you see Wompi or Mercado Pago, reopen the invitation before proceeding. **Exit test mode** restores normal checkout.

Without an invitation, use the [standalone checkout](https://splitflow.saritudev.com/checkout) with **Pay with Varial (Freighter)** or a temporary account. The [hosted issuer](https://splitflow.saritudev.com/api/config) belongs to this demo. Never enter a recovery phrase in SplitFlow.

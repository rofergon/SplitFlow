# SplitFlow v2 on Stellar Testnet

## Set up the backend

1. The v2 notes apply to existing SPLIT_CONTRACT installations. New deployments use TIMED_CONTRACT. See the [v3 upgrade and packaging guide](SPLITFLOW-V3.md).
2. Update the API, worker and checkout together. On startup, the API applies database changes. Check /api/config for configurable and timed flags.
3. Use the test USDC issuer listed in the issuer field. Each provider needs a Stellar G address with an authorized trustline and enough available capacity. The API checks capacity when the order is created. If a wallet stops accepting the asset before settlement, funds may remain on hold until it can receive payments again. The worker retries settlement.
4. The temporary demo wallet receives 100 test USDC once. For larger amounts, use a wallet with sufficient test funds.

## Choose one plugin for WooCommerce classic checkout

**Tinta Raíz** uses SplitFlow-TintaRaiz-v2.zip. Managers and invited guests can simulate payments without paying the COP total or placing a real order. Set SIMULATION_KEY on the API and use the same secret on the WordPress server through the SIMULATION_KEY environment variable or the SPLITFLOW_SIMULATION_KEY constant in wp-config.php. Generate a separate secret from HMAC_KEY with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it out of JavaScript and plugin archives. To use another checkout host, set SPLITFLOW_ORIGIN to its HTTPS origin without /api. The default is https://splitflow.saritudev.com.

**Dedicated USD test store** uses the woo directory in Docker or SplitFlow-Woo-v2.zip. This plugin changes billing fields and how USD amounts appear. Use it only in a dedicated test store. Set API_URL and HMAC_KEY on the WordPress server and STORE_URL and WEBHOOK on the backend. The worker sends payment confirmation to WooCommerce. Only full refunds are supported during the 90-second hold.

## Configure payouts in WordPress

1. Activate WooCommerce and the plugin. Go to WooCommerce → Settings → Payments → SplitFlow → Manage. Select **Show at classic checkout** and save your changes.
2. Go to Products → Edit product → **SplitFlow · Product payouts**. Enable payouts for the product. Variations inherit the parent product rules. For Tinta Raíz, enter the test price per unit in USDC.
3. Select **Add provider** and enter the provider name, public Stellar address, rule and value. Click **Update**. On a 20 USDC sale, a fixed payment of 6 USDC and a 10% royalty leave 12 USDC for the store. The store uses the backend SHOP account.
4. Configure every product in the cart. In USD stores, percentages apply to line totals after discounts and before tax. The store keeps shipping, positive fees and taxes. Tinta Raíz uses the test price multiplied by quantity without converting pesos. When no products have rules, Tinta Raíz keeps the original 20 USDC demo and the USD store keeps its SF-01 example.
5. Check the breakdown and wallet addresses before signing. The backend groups payouts by wallet and supports up to nine provider addresses plus the store. The store must receive a positive amount. Fixed amounts and percentages accept two decimal places. The backend uses integer arithmetic. The contract stores final amounts and addresses authorized by SHOP for each order. It does not read product data or verify product percentages.

## Local checks

Run `cargo test --manifest-path contract/Cargo.toml --locked --lib`, `node --import tsx --test server/allocate.test.ts` and `npx tsc --noEmit`. The v3 package script copies the canonical woo/rules.php into both ZIPs.

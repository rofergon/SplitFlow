# SplitFlow

**Accept one payment in WooCommerce and pay your suppliers on Stellar.**

A store sells a shirt for 20 USDC. The printer charges 6 USDC per shirt and the illustrator earns a 10% royalty. The store needs to pay both partners while keeping enough funds available for a full refund. SplitFlow records those terms at checkout, gives the store time to refund the buyer, then pays everyone in one Stellar transaction.

[**Watch the demo on YouTube**](https://www.youtube.com/watch?v=sMcAzP5G9to) · [**Try WooCommerce**](https://shop.splitflow.saritudev.com) · [**Try a refund**](https://splitflow.saritudev.com/checkout) · [View the v2 payout](https://stellar.expert/explorer/testnet/tx/33518128f5d63d265bbbb8a966a42b88575fc498ff96618b319ee65dea9b8c20)

After the 90-second refund window, the contract pays 6 test USDC to the printer, 2 to the illustrator and 12 to the store.

## Verify the live demo on Stellar Testnet

**Soroban contract ID (v3)**

`CDSLJYXXWLDWVX6IGUB3SSKNKZZBNIDK4IE44ABBLOSG6HR2OI5PQ2SO`

Compare the ID in the [live API configuration](https://splitflow.saritudev.com/api/config) with the [contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDSLJYXXWLDWVX6IGUB3SSKNKZZBNIDK4IE44ABBLOSG6HR2OI5PQ2SO). You can also inspect the [deployment transaction](https://stellar.expert/explorer/testnet/tx/5999de9b565c2b80b2073f3b15e62ca446b8643a119ed4d68d1a3339c0ea2ad8).

In one run of the hosted simulator, two 20 USDC shirts with a 10% discount came to 36 test USDC. Follow the [payment](https://stellar.expert/explorer/testnet/tx/c69d6f474b05a6d0d9f59a1e160e9e3543eca086bac2cb7dab0fd7db94e1d378) and [full refund](https://stellar.expert/explorer/testnet/tx/2e24988d20b8b563f7a3d77dcb1bb291ac94a7d8c3a60657811af4e2a3d7f3e6) on the same contract.

## Explore v3 on Stellar Testnet

Use the [simulator](https://splitflow.saritudev.com/demo) to change the price, quantity, discount and commission. Open **WooCommerce → SplitFlow** to review net sales, export a CSV and issue partner links. Direct visits to [the dashboard](https://splitflow.saritudev.com/dashboard) or [partner portal](https://splitflow.saritudev.com/partners) show sample data until authenticated.

With v3, a 5 USDC refund on the example sale reduces the payout from 20 to 15. The workshop gets 4.50, the illustrator gets 1.50 and the store gets 9. A separate [v3 contract deployed from a local setup](https://stellar.expert/explorer/testnet/contract/CBXE3W2JPN76HABGQ7EW6PSCCPHBBGHU4ST7EBOS52KAAC7YMJEJCLTS) recorded this [Testnet payment](https://stellar.expert/explorer/testnet/tx/cff7cd00428173d1d2b47d6c1fdee5ddf62006c9f5a386487b6dd63f0b79ca10), [partial refund](https://stellar.expert/explorer/testnet/tx/6b3190795c44cfebf078b4cd34fc3ecbd0db4535ec9bb49dda72b4335ae15ac3) and [settlement](https://stellar.expert/explorer/testnet/tx/95f3c9051f7158c761494b67abf663f4d20e95df8d1758b57d2dbec5e20fd973).

[Live documentation](https://splitflow.saritudev.com/docs) · [v3 setup and operations](docs/SPLITFLOW-V3.md) · [Node.js SDK](sdk/index.ts) · [Local integration tests](OPERATIONS.md#testing-and-reconciliation)

## Try both outcomes

Use fictional details on **Stellar Testnet**. A temporary account lets you try the demo without a wallet extension. The demo issues its own test tokens. They have no monetary value.

| Try | What to do | What to look for |
| --- | --- | --- |
| [Pay the suppliers](https://shop.splitflow.saritudev.com) | Add the Horizon T-shirt to the cart, check out with SplitFlow and pay 20 test USDC. Wait 90 seconds plus ledger confirmation. | The receipt shows a single settlement with three transfers. The worker runs even if you close the tab. |
| [Refund the buyer](https://splitflow.saritudev.com/checkout) | Pay in the standalone checkout and select **Request a refund** before the countdown ends. | The original payer gets all 20 back. The contract blocks any later payout for that order. |

On the [earlier v2 contract](https://stellar.expert/explorer/testnet/contract/CB4JW2UNTLKCF6PYKKH3FKYCLAH7EOOLV7EFIBCUZ3MAJ4PSNFCFJW6B), WooCommerce test order **16** corresponds to SplitFlow **#29B93CD8**. Follow [order creation](https://stellar.expert/explorer/testnet/tx/546de91065bd229c3cbc788205838a7f0332e7407d488c1e3234468b2b6211cb), [payment](https://stellar.expert/explorer/testnet/tx/b0343c566094452a96cbaca6a9f01211da16a51270b12b52c37acb772985598d) and [settlement](https://stellar.expert/explorer/testnet/tx/33518128f5d63d265bbbb8a966a42b88575fc498ff96618b319ee65dea9b8c20) in Stellar Expert. Ledger 6375133 records credits of 6, 2 and 12 test USDC.

## Why use a smart contract?

A store can calculate commissions in a spreadsheet. The harder part is making sure a fully refunded sale never pays a supplier, or that a failed transfer never leaves one partner paid and another waiting.

[SplitFlow’s Rust contract](contract/src/lib.rs) runs on [Soroban](https://developers.stellar.org/docs/build/smart-contracts/overview). It stores the payout rules with each order and calls the [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract) to transfer tokens. The store controls whether to refund during the window. The caller who triggers settlement cannot choose new recipients or change their shares.

| Contract call | Who authorizes it | What changes |
| --- | --- | --- |
| `create_timed` or `create_split` | Store | Records the total and each share. The default hold is 90 seconds. |
| `pay` | Buyer | Locks the funds and starts the selected window using ledger time. |
| `refund_to` | Store, during the hold | Returns the difference up to the requested cumulative refund. The remaining shares are proportional. |
| `delivered` | Store, on delivery orders | Shortens the hold to the earlier of its deadline and 90 seconds from confirmation. |
| `refund` | Store | Returns the full remaining balance during the hold, or after a delay of 24 hours past release if still unsettled. |
| `settle` | Anyone, from the deadline onward | Executes all payouts atomically. If one fails, the order stays paid and the entire settlement can be retried. |

## How WooCommerce and Stellar work together

The [WooCommerce gateway](woo/splitflow.php) links each store order to a SplitFlow ID through the [API](server/api.ts). The [checkout](app/pay.ts) checks the order on Stellar before the buyer signs. The [worker](server/worker.ts) confirms payment to WooCommerce and calls `settle` when the funds are eligible. The store can issue a [full or partial refund from WooCommerce](OPERATIONS.md#try-woocommerce) during the hold.

### Field example · Tinta Raíz

The [Tinta Raíz integration](integrations/tintaraiz/splitflow-testnet.php) adds a Testnet payment option to an existing storefront. Invited testers can use Varial on a real product page without creating a commercial order or shipment. The public WooCommerce sandbox above creates test orders so anyone can try the gateway.

[Invited tester guide](README.en.md#try-tinta-raíz-with-varial)

## Configure a product

In WordPress, open **Products → Edit product → SplitFlow · Product payouts**. Enable payouts and add each provider’s public Stellar address. Choose a fixed amount per unit or a percentage of the line total. The remainder goes to the store. SplitFlow combines amounts for shared wallets across the cart and stores the final amounts on Stellar when the order opens.

[Configuration guide](docs/SPLITFLOW-V3.md) · [Public deployment](OPERATIONS.md#hosted-contract)

The dedicated USD sandbox changes billing fields and currency labels. Use the separate Tinta Raíz plugin on the commercial storefront for invited simulations only. This project is for Testnet and has not been audited for real funds.

## How to run

Open the [hosted checkout](https://splitflow.saritudev.com/checkout) to try SplitFlow without installing anything. For a local demo, follow the steps below.

Install Git, Node.js 24, Rust stable via rustup and Docker with Compose v2. Start Docker and keep an internet connection for Stellar Testnet.

```sh
git clone https://github.com/rofergon/SplitFlow.git
cd SplitFlow
npm ci
npm run local
```

No environment variables or wallet keys are required up front. On first run, `npm run local` creates a private `.env`, funds test accounts through Friendbot and deploys your own contract to Stellar Testnet. Leave [`.env.example`](.env.example) as a reference. Keep `.env` private and reuse it on subsequent runs.

When Next.js reports **Ready**, open the [local store](http://localhost:8097) or [checkout](http://localhost:3000/checkout). Run `npm run test:woo` in a second terminal to check the payment and WooCommerce notification flow.

[English setup](README.en.md) · [Tests and reconciliation](OPERATIONS.md#testing-and-reconciliation) · [Deployment](OPERATIONS.md#operations) · [Limitations](OPERATIONS.md#limitations) · [Technical proposal](SplitFlow-EN.pdf) · [ISC license](LICENSE)

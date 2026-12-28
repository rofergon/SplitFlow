"use client";
import { Header, Footer } from "../ui";
export default function Docs() {
  return (
    <>
      <Header />
      <main className="wrap page docs">
        <h1>SplitFlow guide</h1>
        <p className="lede">
          Set up a test sale with WooCommerce or the Node.js SDK.
        </p>
        <section className="panel">
          <h2>WooCommerce</h2>
          <ol>
            <li>
              Install Node.js 24, Rust and Docker. In the repository, run npm ci
              and npm run local. Use the isolated test shop.
            </li>
            <li>
              In Products → Edit → SplitFlow, add each Stellar address and set a
              fixed unit cost or a percentage of the discounted line total.
            </li>
            <li>
              To set a volume rate, enter the minimum quantity and new rate for
              the whole line. The store must keep a positive balance.
            </li>
            <li>
              Open WooCommerce → SplitFlow to view orders, invite partners and
              export data. Use Refund via SplitFlow on the order to return
              funds.
            </li>
          </ol>
          <h2>Refunds and timing</h2>
          <p>
            The demo holds payments for 90 seconds. The v3 contract supports 24
            hours, 7 days or delivery confirmation from order actions, capped at
            30 days. Partial refunds reduce all shares proportionally. If
            settlement is stalled a day past release, the store can return the
            balance to the buyer.
          </p>
          <h2>SDK · Node.js</h2>
          <p>
            Keep the merchant key server-side. Each line uses discounted cents.
            Reuse the same reference when retrying after a network error.
          </p>
          <pre>{`import { splitFlow } from "./sdk";
const sf = splitFlow(process.env.ORIGIN!, process.env.HMAC_KEY!);
const order = await sf.create("sale-104", [{
  product: "Horizon", quantity: 1, cents: 2000,
  rules: [{
    name: "Studio", account: artistAddress,
    kind: "bps", value: 1000
  }]
}]);
const receipt = await sf.status(order.id);`}</pre>
          <div className="actions">
            <a className="btn" href="/demo">
              Open simulator
            </a>
            <a className="link" href="https://github.com/rofergon/SplitFlow">
              Repository ↗
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

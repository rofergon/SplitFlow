"use client";
import { useEffect } from "react";
import {
  ArrowRight,
  Play,
  Settings2,
  Timer,
  GitFork,
  ShoppingBag,
} from "lucide-react";
import { Header, Footer } from "./ui";
import { Flow } from "./flow";
import { simulate, initial } from "../shared/demo";
export default function Home() {
  useEffect(() => {
    if (
      /^#[a-f0-9]{32}\./.test(location.hash) ||
      new URLSearchParams(location.search).has("store")
    )
      location.replace("/checkout" + location.search + location.hash);
  }, []);
  return (
    <>
      <Header />
      <main>
        <section className="hero wrap">
          <div className="pitch">
            <div className="eyebrow">
              <ShoppingBag size={16} />
              WooCommerce <em>×</em> Stellar
            </div>
            <h1>
              One payment.
              <br />
              <span>Everyone gets their share.</span>
            </h1>
            <p>
              Split every sale between suppliers, creators and your store. You
              set the rules and SplitFlow handles the payouts on Stellar.
            </p>
            <div className="actions">
              <a className="btn" href="/demo">
                Simulate a split
                <ArrowRight size={18} />
              </a>
              <a className="btn secondary" href="/checkout">
                <Play size={16} />
                Try checkout
              </a>
            </div>
            <p className="subtext">
              <i /> Try on Testnet without real money or sign-up
            </p>
          </div>
          <div className="art">
            <Flow {...simulate(initial)!} />
          </div>
        </section>
        <section className="steps wrap">
          {(
            [
              [
                Settings2,
                "Define your rules",
                "Set a cost per unit or a commission per sale in WooCommerce.",
              ],
              [
                Timer,
                "Allow time for refunds",
                "The contract holds the payment for the agreed refund window.",
              ],
              [
                GitFork,
                "Verify every payout",
                "Inspect every recipient’s transfer in one Stellar transaction.",
              ],
            ] as const
          ).map(([Icon, title, text]) => (
            <div key={title}>
              <Icon />
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
          ))}
        </section>
      </main>
      <Footer />
    </>
  );
}

"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  LoaderCircle,
  Plus,
  ReceiptText,
  CircleUserRound,
  Info,
  X,
  ShieldCheck,
} from "lucide-react";
import { api, purchase, random } from "../pay";
import { Brand } from "../ui";
import { money } from "../../shared/money";
import {
  Account,
  Transactions,
  explorer,
  labels,
  saveReceipt,
  type Order,
} from "./receipt";
import { Breakdown } from "./breakdown";
import "../style.css";

export default function Checkout() {
  const [ref, setRef] = useState(""),
    [tinta, store] = useState(false),
    [busy, progress] = useState(""),
    [error, warn] = useState(""),
    [order, show] = useState<Order>(),
    [now, tick] = useState(0),
    [modal, dialog] = useState(""),
    [contract, config] = useState(""),
    [unavailable, failed] = useState(false);
  const [id, token] = ref.split(".");
  const paid = order?.status === "Paid",
    open = !order || order.status === "Open",
    remaining = Math.max(0, (order?.release || 0) - now);
  const total = money(order?.total ?? "200000000"),
    amount = order?.plan ? total : "20";
  const loading = !!id && !order,
    terminal =
      !!order && ["Settled", "Expired", "Refunded"].includes(order.status);
  const finalEvent =
    terminal &&
    (order.status === "Expired" ||
      order.events.some((e) => e.kind === order.status));
  useEffect(() => {
    const fromStore =
      new URLSearchParams(location.search).get("store") === "tintaraiz";
    store(fromStore);
    setRef(location.hash.slice(1));
    if (
      !location.hash &&
      !fromStore &&
      !sessionStorage.demoSeen &&
      !sessionStorage.secret
    ) {
      dialog("info");
      sessionStorage.demoSeen = "1";
    }
    api("config")
      .then((c) => config(c.contract))
      .catch(() => {});
    function update() {
      tick(Math.floor(Date.now() / 1000));
    }
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!id || finalEvent || busy) return;
    let alive = true,
      timeout: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const active =
          order?.id === id && order.status === "Paid" && order.woo
            ? order.receipt
            : token;
        const o = await api("orders/" + id, undefined, active);
        if (alive) {
          show(o);
          failed(false);
        }
      } catch {
        if (alive) failed(true);
      }
      if (alive) timeout = setTimeout(update, document.hidden ? 30000 : 4500);
    }
    void update();
    return () => {
      alive = false;
      clearTimeout(timeout);
    };
  }, [ref, finalEvent, busy, order?.status]);
  const stamp = order?.events.map((e) => e.hash).join(",");
  useEffect(() => {
    if (order && order.id === id && order.receipt && order.status !== "Open")
      saveReceipt(order);
  }, [id, order?.status, stamp]);
  async function act(external = false) {
    warn("");
    try {
      if (open) {
        progress("Creating order");
        let target = id,
          access = token;
        if (!target) {
          const r = await api("orders", {
            attempt: (sessionStorage.attempt ||= random()),
          });
          target = r.id;
          access = r.token;
          setRef(target + "." + access);
          history.replaceState(null, "", "#" + target + "." + access);
          delete sessionStorage.attempt;
        }
        await purchase(target, progress, access, external, order);
        show(await api("orders/" + target, undefined, access));
      } else if (paid) {
        progress("Confirming refund");
        show(await api("orders/" + id, { action: "refund" }, token));
      } else {
        show(undefined);
        setRef("");
        failed(false);
        history.replaceState(null, "", "/checkout");
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      progress("");
    }
  }
  const hold = order?.hold ?? 90;
  const duration =
    hold === 86400
      ? "24 hours"
      : hold % 86400 === 0
        ? hold / 86400 + " days"
        : hold + " seconds";
  const release = order?.release
    ? new Date(order.release * 1000).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
  const notice = open
    ? (order?.delivery
        ? "Payout 90 s after delivery confirmation, at most " +
          duration +
          " after payment."
        : "The contract holds your payment for " + duration + ".") +
      (order?.woo
        ? " Contact the store for a refund."
        : " You can request a full refund during this window.")
    : paid
      ? remaining
        ? (remaining > 3600
            ? (order?.delivery
                ? "Awaiting delivery. Payout by "
                : "Scheduled payout on ") + release
            : "Payout in " + remaining + " s") +
          (order?.woo ? ". Contact the store for a refund." : "")
        : order?.blocked
          ? "Payout delayed. The store should check the receiving accounts."
          : "Waiting for Stellar to confirm the payouts…"
      : order?.status === "Settled"
        ? "All recipients received their share."
        : order?.status === "Expired"
          ? "This order expired without payment. Start checkout again."
          : "Your full payment was refunded.";
  return (
    <div className="checkout">
      <header>
        <nav>
          <Brand />
          <aside>
            <small>
              <i /> Stellar Testnet
            </small>
            <button
              className="account-button"
              aria-label="My account"
              disabled={!!busy}
              onClick={() => dialog("account")}
            >
              <CircleUserRound size={18} />
              <span className="title">My account</span>
            </button>
            <button
              className="help"
              aria-label="How it works"
              onClick={() => dialog("info")}
            >
              <Info size={17} />
              How it works
            </button>
          </aside>
        </nav>
      </header>
      <main>
        <section>
          {!loading &&
            ((!order?.plan && !tinta) ||
              order?.plan?.items[0]?.endsWith("× Horizon T-shirt")) && (
              <div className="photo">
                <img src="/horizon.png" alt="Tropical print T-shirt" />
                <b>✳　TINTA RAÍZ</b>
              </div>
            )}
          <div className="product">
            <div>
              <h2>
                {loading
                  ? "Loading order…"
                  : tinta
                    ? "Tinta Raíz · Testnet"
                    : order?.plan
                      ? "Your order"
                      : "Horizon T-shirt"}
              </h2>
              {order?.plan?.items.map((item, i) => (
                <p key={i}>{item}</p>
              ))}
              <p>
                {tinta
                  ? "Simulation only. No purchase or delivery. Sign with Varial on Testnet."
                  : "Test USDC · No monetary value"}
              </p>
            </div>
          </div>
        </section>
        <article>
          <div className="over">
            {id ? "ORDER #" + id.slice(0, 8).toUpperCase() : "PAYMENT SUMMARY"}
          </div>
          <h1>{open ? "Confirm your payment" : labels[order!.status]}</h1>
          <div className="total">
            <span>
              {open
                ? "Total due"
                : order?.status === "Expired"
                  ? "Order total"
                  : order?.status === "Refunded"
                    ? "Refunded"
                    : "Total paid"}
            </span>
            <strong>
              <em>$</em>
              {loading ? "…" : total} <sub>USDC</sub>
            </strong>
          </div>
          <div className="divider" />
          {!loading && (
            <>
              <Breakdown order={order} />
              <div className="notice">
                {open || paid ? <Clock3 size={19} /> : <Check size={19} />}
                <div>{notice}</div>
              </div>
            </>
          )}
          {(unavailable || error) && (
            <p role="alert">
              {error ||
                "Unable to open the order. Check your connection or return to the store if the link expired."}
            </p>
          )}
          {order?.readOnly && <p>Read-only receipt</p>}
          {order?.woo && !open ? (
            <a className="cta" href={order.returnUrl || "/"}>
              Return to store
              <ArrowRight />
            </a>
          ) : order?.readOnly ? null : !tinta || !terminal ? (
            <button
              className="cta"
              disabled={!!busy || loading || (paid && !remaining)}
              onClick={() => act(tinta)}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" size={19} />
                  {busy}
                </>
              ) : open ? (
                <>
                  {loading
                    ? "Loading..."
                    : tinta
                      ? "Sign " + amount + " test USDC in wallet"
                      : "Pay " + amount + " USDC"}
                  <ArrowRight size={19} />
                </>
              ) : paid ? (
                "Request a refund"
              ) : (
                <>
                  <Plus size={18} />
                  New order
                </>
              )}
            </button>
          ) : null}
          {open && !tinta && !order?.readOnly && (
            <button
              className="receipt"
              disabled={!!busy || loading}
              onClick={() => act(true)}
            >
              Pay with Varial (Freighter) · Testnet
            </button>
          )}
          {tinta && (
            <a
              className="receipt"
              href="https://tintaraiz.com/finalizar-compra/"
            >
              Return to Tinta Raíz
            </a>
          )}
          {order && (
            <button className="receipt" onClick={() => dialog("receipt")}>
              <ReceiptText size={16} />
              View Stellar receipt
            </button>
          )}
        </article>
      </main>
      <footer>
        <span>
          <ShieldCheck size={17} />
          Stellar Testnet
        </span>
        {(contract || order) && (
          <a
            target="_blank"
            rel="noopener"
            href={explorer + "contract/" + (order?.contract ?? contract)}
          >
            View contract
            <ArrowUpRight size={16} />
          </a>
        )}
      </footer>
      {modal && (
        <dialog
          aria-labelledby="dialog-title"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => dialog("")}
        >
          <div>
            <button aria-label="Close" onClick={() => dialog("")}>
              <X />
            </button>
            <h2 id="dialog-title">
              {modal === "account"
                ? "My account"
                : modal === "info"
                  ? "How it works"
                  : "Testnet receipt"}
            </h2>
            {modal === "account" ? (
              <Account />
            ) : modal === "info" ? (
              <>
                <p>
                  Try a payment on Stellar Testnet. The tokens have no monetary
                  value.
                </p>
                <ol className="demo-steps">
                  <li>
                    {tinta
                      ? "Connect Varial on Testnet. First approve the trustline, then sign the payment."
                      : "Use Varial or a temporary wallet. Funding the first 100 test USDC can take a minute."}
                  </li>
                  <li>
                    {order?.woo
                      ? "Ask the store for refunds during the hold."
                      : "Request a refund within 90 seconds or wait for automatic payout."}
                  </li>
                  <li>Open the receipt to verify the transactions.</li>
                </ol>
                <div className="demo-links">
                  <a href="/docs">Docs ↗</a>
                  <a href="https://github.com/rofergon/SplitFlow">GitHub ↗</a>
                </div>
                <button className="demo-start" onClick={() => dialog("")}>
                  Try the demo
                  <ArrowRight size={18} />
                </button>
              </>
            ) : (
              order && (
                <>
                  <Transactions events={order.events} />
                  <p>Events may take a few seconds to appear.</p>
                </>
              )
            )}
          </div>
        </dialog>
      )}
    </div>
  );
}

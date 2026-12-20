"use client";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Scissors,
  PenTool,
  Store,
  ShieldCheck,
  Clock3,
  Check,
  LoaderCircle,
  Plus,
  ReceiptText,
  X,
  Info,
  LockKeyhole,
  GitFork,
} from "lucide-react";
import { api, random, purchase } from "./pay";
type Order = {
  contract?: string;
  id: string;
  status: string;
  woo: string;
  release: number;
  returnUrl: string;
  events: { hash: string; kind: string }[];
};
const labels: Record<string, string> = {
  Open: "Order created",
  Paid: "Payment on hold",
  Settled: "Payouts complete",
  Refunded: "Payment refunded",
  Expired: "Order expired",
};
const link = "https://stellar.expert/explorer/testnet/";
export default function Page() {
  const [busy, B] = useState(""),
    [error, E] = useState(""),
    [order, O] = useState<Order>(),
    [ref, R] = useState(""),
    [now, N] = useState(0),
    [modal, M] = useState(""),
    [contract, C] = useState("");
  const [id, token] = ref.split(".");
  const status = order?.status || "Open",
    paid = status === "Paid",
    open = status === "Open",
    remaining = Math.max(0, (order?.release || 0) - now);
  useEffect(() => {
    R(location.hash.slice(1));
    api("config")
      .then((c) => C(c.contract))
      .catch(() => E("The API is unavailable."));
    const tick = () => N(Math.floor(Date.now() / 1000));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!id) return;
    let active = true;
    const update = () =>
      api("orders/" + id, undefined, token)
        .then((o) => {
          if (active) O(o);
        })
        .catch(() => {
          if (active) E("Couldn’t load this order.");
        });
    update();
    const t = setInterval(update, 4500);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [ref]);
  async function act() {
    E("");
    try {
      if (open) {
        B("Creating order");
        let target = id,
          access = token;
        if (!target) {
          const r = await api("orders", {
            attempt: (sessionStorage.attempt ||= random()),
          });
          target = r.id;
          access = r.token;
          R(target + "." + access);
          history.replaceState(null, "", "#" + target + "." + access);
          delete sessionStorage.attempt;
        }
        await purchase(target, B, access);
        O(await api("orders/" + target, undefined, access));
      } else if (paid) {
        B("Confirming refund");
        O(await api("orders/" + id, { action: "refund" }, token));
      } else reset();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B("");
    }
  }
  function reset() {
    R("");
    O(undefined);
    E("");
    history.replaceState(null, "", "/");
  }
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <span>
              <GitFork size={24} strokeWidth={2.6} />
            </span>
            SplitFlow
          </div>
          <aside>
            <small>
              <i />
              Stellar Testnet
            </small>
            <button className="help" onClick={() => M("info")}>
              <Info size={17} />
              How it works
            </button>
          </aside>
        </nav>
      </header>
      <main>
        <section>
          <div className="photo">
            <img
              src="/selva.svg"
              alt="Natural cotton T-shirt with an Andean landscape print"
            />
            <b>✳　TINTA RAÍZ</b>
          </div>
          <div className="product">
            <div>
              <h2>Horizon T-shirt</h2>
              <p>Natural cotton · Size M · Qty 1</p>
            </div>
            <strong>20 USDC</strong>
          </div>
        </section>
        <article>
          <div className="over">
            {id ? "ORDER #" + id.slice(0, 8).toUpperCase() : "PAYMENT SUMMARY"}
          </div>
          <h1>{open ? "Confirm your payment" : labels[status]}</h1>
          <div className="total">
            <span>
              {status === "Refunded"
                ? "Refunded"
                : open
                  ? "Total due"
                  : "Total paid"}
            </span>
            <strong>
              <em>$</em>20.00 <sub>USDC</sub>
            </strong>
          </div>
          <div className="divider" />
          <h3>Payment breakdown</h3>
          <div className="bar">
            <div />
            <div />
            <div />
          </div>
          {(
            [
              ["Workshop", "Production", 6, Scissors],
              ["Illustrator", "Royalty", 2, PenTool],
              ["Tinta Raíz", "Merchant", 12, Store],
            ] as const
          ).map(([name, role, n, Icon], i) => (
            <div className={"row r" + i} key={name}>
              <span className="icon">
                <Icon size={18} />
              </span>
              <b>{name}</b>
              <span className="role">{role}</span>
              <strong>
                {n}.00 <sub>USDC</sub>
              </strong>
            </div>
          ))}
          <div className="notice">
            {open || paid ? <Clock3 size={19} /> : <Check size={19} />}
            <div>
              {open ? (
                <>
                  The contract holds your payment for <b>90 seconds</b>. You can
                  request a full refund before it pays the recipients.
                </>
              ) : paid ? (
                remaining ? (
                  "Automatic payout in " +
                  remaining +
                  " s. " +
                  (order?.woo
                    ? "Contact the store for a refund."
                    : "You can still get all 20 USDC back.")
                ) : (
                  "Waiting for Stellar to confirm the payouts…"
                )
              ) : status === "Settled" ? (
                "All three recipients received their share."
              ) : status === "Expired" ? (
                "The payment window has closed."
              ) : (
                "All 20 USDC are back in your account."
              )}
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
          {order?.woo && !open ? (
            <a className="cta" href={order.returnUrl}>
              Return to store <ArrowRight />
            </a>
          ) : (
            <button
              className="cta"
              disabled={!!busy || (paid && !remaining) || (!!id && !order)}
              onClick={act}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" size={19} />
                  {busy}
                </>
              ) : open ? (
                <>
                  Pay 20 USDC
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
          )}
          {order ? (
            <button className="receipt" onClick={() => M("receipt")}>
              <ReceiptText size={16} />
              View Stellar receipt
            </button>
          ) : (
            <div className="safe">
              <LockKeyhole size={14} />
              Test USDC · No monetary value
            </div>
          )}
        </article>
      </main>
      <footer>
        <span>
          <ShieldCheck size={17} />
          Secured by Soroban
        </span>
        {contract && (
          <a href={link + "contract/" + (order?.contract ?? contract)} target="_blank">
            View contract <ArrowUpRight size={16} />
          </a>
        )}
      </footer>
      {modal && (
        <dialog open>
          <div>
            <button aria-label="Close" onClick={() => M("")}>
              <X />
            </button>
            <h2>{modal === "info" ? "How it works" : "Testnet receipt"}</h2>
            {modal === "info" ? (
              <>
                <p>
                  When you select Pay, your browser creates a temporary account
                  and signs the payment. The demo provides test XLM and USDC
                  from a custom issuer. Your first purchase may take a minute.
                </p>
                <p>
                  Try two orders. Request a refund for the first and wait 90
                  seconds for the second to pay out. Stellar records each
                  transaction.
                </p>
              </>
            ) : (
              <>
                {order?.events.map((e) => (
                  <a target="_blank" key={e.hash} href={link + "tx/" + e.hash}>
                    {labels[e.kind]} · {e.hash.slice(0, 8)}{" "}
                    <ArrowUpRight size={16} />
                  </a>
                ))}
                <p>Events may take a few seconds to appear.</p>
              </>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}

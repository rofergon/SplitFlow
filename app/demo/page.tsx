"use client";
import { useState } from "react";
import { ArrowRight, Undo2, RefreshCw } from "lucide-react";
import { Header, Footer } from "../ui";
import { simulate, initial, type Scenario } from "../../shared/demo";
import { Flow } from "../flow";
import { api, random } from "../pay";
export default function Demo() {
  const fields: [keyof Scenario, string][] = [
    ["price", "Unit price · USDC"],
    ["quantity", "Quantity"],
    ["discount", "Discount · %"],
    ["cost", "Workshop per unit · USDC"],
    ["royalty", "Royalty · %"],
  ];
  const [scenario, set] = useState(initial),
    [refund, reverse] = useState(false),
    [busy, wait] = useState(false),
    [failed, fail] = useState(false);
  const result = simulate(scenario);
  async function checkout() {
    wait(true);
    fail(false);
    try {
      const key = "sim:" + JSON.stringify(scenario);
      const order = await api("orders", {
        action: "demo",
        scenario,
        attempt: (sessionStorage[key] ||= random()),
      });
      sessionStorage.removeItem(key);
      location.assign("/checkout#" + order.id + "." + order.token);
    } catch {
      fail(true);
      wait(false);
    }
  }
  return (
    <>
      <Header />
      <main className="wrap page">
        <h1>Simulate your split</h1>
        <p className="lede">
          Adjust the order and see each partner’s share before you pay.
        </p>
        <div className="demo-grid">
          <div className="panel">
            <div className="pair">
              <h2>Horizon T-shirt</h2>
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  set(initial);
                  reverse(false);
                  fail(false);
                }}
              >
                Reset
              </button>
            </div>
            {fields.map(([key, title]) => {
              const scale = key === "quantity" ? 1 : 100;
              return (
                <label className="field" key={key}>
                  {title}
                  <input
                    type="number"
                    disabled={busy}
                    min={key === "discount" ? 0 : 1 / scale}
                    step={1 / scale}
                    max={
                      key === "quantity"
                        ? 999
                        : key === "discount" || key === "royalty"
                          ? 99.99
                          : 100000
                    }
                    value={
                      Number.isFinite(scenario[key])
                        ? scenario[key] / scale
                        : ""
                    }
                    onChange={(e) => {
                      const x = e.currentTarget.valueAsNumber * scale;
                      set({
                        ...scenario,
                        [key]: scale === 100 ? Math.round(x) : x,
                      });
                      reverse(false);
                      fail(false);
                    }}
                  />
                </label>
              );
            })}
            {!result ? (
              <p className="warning" role="alert">
                Check amounts and leave a positive balance for the store.
              </p>
            ) : (
              <>
                <div className="actions">
                  <button
                    disabled={busy || refund}
                    className="btn"
                    onClick={checkout}
                  >
                    {busy ? "Creating order…" : "Pay on Testnet"}
                    <ArrowRight size={17} />
                  </button>
                  <button
                    disabled={busy}
                    className="btn secondary"
                    onClick={() => reverse(!refund)}
                  >
                    {refund ? <RefreshCw size={16} /> : <Undo2 size={16} />}
                    {refund ? "Show split" : "Simulate refund"}
                  </button>
                </div>
                <p className="notes">
                  {refund
                    ? "The customer gets the full amount back. Nobody receives a payout."
                    : result.total > 1000000000n
                      ? "Above 100 USDC, use a funded Testnet wallet."
                      : "No wallet needed to simulate. Payments on Testnet use test tokens."}
                </p>
              </>
            )}
            {failed && (
              <p className="warning" role="alert">
                Order creation failed. Check the API, configurable contract and
                Testnet limits.
              </p>
            )}
          </div>
          <div className="art">
            {result ? (
              <Flow {...result} qty={scenario.quantity} refund={refund} />
            ) : (
              <p className="muted">Waiting for a valid split</p>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

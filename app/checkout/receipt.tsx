import { useState, useEffect } from "react";
import { ArrowUpRight, Copy } from "lucide-react";
import { money, type Plan } from "../../shared/money";
export type Order = {
  id: string;
  status: string;
  total: string;
  plan: Plan | null;
  contract: string;
  woo: string | null;
  release: number;
  hold: number;
  delivery: boolean;
  returnUrl: string | null;
  refunded: string;
  blocked: boolean;
  readOnly: boolean;
  receipt: string;
  events: { kind: string; hash: string }[];
};
type Receipt = Pick<Order, "id" | "status" | "total" | "events" | "receipt"> & {
  saved: number;
};
export const explorer = "https://stellar.expert/explorer/testnet/";
export const labels: Record<string, string> = {
  Open: "Order created",
  Paid: "Payment on hold",
  Settled: "Payouts complete",
  Expired: "Order expired",
  Refunded: "Payment refunded",
  Partial: "Partial refund",
  Delivered: "Delivery confirmed",
};
export function receipts(): Receipt[] {
  try {
    return JSON.parse(localStorage.getItem("sfReceipts") || "[]").filter(
      (r: Receipt) => r.saved > Date.now() - 35 * 86400000,
    );
  } catch {
    return [];
  }
}
export function saveReceipt(o: Order) {
  const { id, status, total, events, receipt } = o;
  const saved = receipts();
  const next = {
    id,
    status,
    total,
    events,
    receipt,
    saved: saved.find((r) => r.id === id)?.saved ?? Date.now(),
  };
  try {
    localStorage.setItem(
      "sfReceipts",
      JSON.stringify([next, ...saved.filter((r) => r.id !== id)].slice(0, 40)),
    );
  } catch {}
}
export function Transactions({ events }: { events: Order["events"] }) {
  return (
    <>
      {events.map((e) => (
        <a
          key={e.hash}
          target="_blank"
          rel="noopener"
          href={explorer + "tx/" + e.hash}
        >
          {labels[e.kind] || e.kind} · {e.hash.slice(0, 8)}{" "}
          <ArrowUpRight size={15} />
        </a>
      ))}
      {!events.length && <p>Waiting for Stellar transactions.</p>}
    </>
  );
}
export function Account() {
  const [address, set] = useState(""),
    [message, say] = useState(""),
    [history, change] = useState(receipts);
  useEffect(() => {
    if (sessionStorage.secret)
      import("@stellar/stellar-sdk")
        .then((S) =>
          set(S.Keypair.fromSecret(sessionStorage.secret).publicKey()),
        )
        .catch(() => say("Address unavailable."));
  }, []);
  return (
    <div className="account">
      <p>Temporary wallet · Stellar Testnet</p>
      {address ? (
        <>
          <code>{address}</code>
          <div className="wallet-actions">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(address);
                  say("Copied");
                } catch {
                  say("Select the address.");
                }
              }}
            >
              <Copy size={15} />
              Copy address
            </button>
            <a
              href={explorer + "account/" + address}
              target="_blank"
              rel="noopener"
            >
              Explorer <ArrowUpRight size={15} />
            </a>
          </div>
        </>
      ) : (
        <p>Your first demo payment creates a wallet in this tab.</p>
      )}
      <span role="status">{message}</span>
      <h3>My receipts ({history.length})</h3>
      <p>
        Closing the tab clears the temporary wallet. Read-only receipts last up
        to 35 days in this browser.
      </p>
      {history.map((o) => (
        <details key={o.id}>
          <summary>
            #{o.id.slice(0, 8)} · {money(o.total)} USDC{" "}
            <span>{labels[o.status]}</span>
          </summary>
          <Transactions events={o.events} />
          <a
            href={"/checkout#" + o.id + "." + o.receipt}
            target="_blank"
            rel="noopener"
          >
            Refresh receipt ↗
          </a>
        </details>
      ))}
      {history.length > 0 && (
        <button
          onClick={() => {
            localStorage.removeItem("sfReceipts");
            change([]);
          }}
        >
          Clear local history
        </button>
      )}
    </div>
  );
}

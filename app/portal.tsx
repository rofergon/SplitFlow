"use client";
import { useEffect, useState, useRef } from "react";
import {
  Download,
  RefreshCw,
  ArrowUpRight,
  LogOut,
  ChevronDown,
  Wallet,
  Clock3,
  ShoppingBag,
  Users,
} from "lucide-react";
import { Header, Footer } from "./ui";
import {
  csv,
  preview,
  summary,
  displayAmount,
  type Report,
  type Entry,
} from "./report";
import { money } from "../shared/money";
import "./portal.css";
const short = (s: string) =>
  s.length > 18 ? s.slice(0, 6) + "…" + s.slice(-5) : s;
function download(rows: Entry[], sample: boolean) {
  const blob = new Blob(["\ufeff", csv(rows)], {
    type: "text/csv;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = sample ? "splitflow-demo.csv" : "splitflow.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
async function request(path: string, key: string, body?: object) {
  const r = await fetch("/api/portal/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
function Trend({
  rows,
  shop,
  now,
}: {
  rows: Entry[];
  shop: string | null;
  now: number;
}) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const bars = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(today);
    date.setDate(today.getDate() - 13 + i);
    const data = summary(
      rows.filter(
        (r) => new Date(r.created).toDateString() === date.toDateString(),
      ),
      shop,
    );
    return {
      ...data,
      label: date.toLocaleDateString("en-US", {
        month: "numeric",
        day: "numeric",
      }),
    };
  });
  const max = Math.max(1, ...bars.map((b) => Number(b.sales)));
  return (
    <div className="panel trend">
      <div className="pair">
        <h2>Last 14 days</h2>
        <span className="legend">
          {shop ? "Store" : "Paid"}
          <em />
          {shop ? "Partners" : "Held"}
        </span>
      </div>
      <div className="bars">
        {bars.map((b) => (
          <div
            className="bar-col"
            key={b.label}
            tabIndex={0}
            aria-label={b.label + " · " + money(b.sales) + " USDC"}
          >
            <span>{money(b.sales)}</span>
            <div
              style={{
                height: (100 * Number(shop ? b.partners : b.held)) / max + "%",
              }}
            />
            <div
              style={{
                height:
                  (100 * Number(shop ? b.merchant : b.settled)) / max + "%",
              }}
            />
            <small>{b.label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
export default function Portal({ partner }: { partner: boolean }) {
  const [data, set] = useState<Report>(),
    [key, auth] = useState(""),
    [error, fail] = useState(false),
    [now, tick] = useState(0),
    [loading, wait] = useState(false);
  const [query, search] = useState(""),
    [state, filter] = useState(""),
    [range, period] = useState("0"),
    [selected, expand] = useState(""),
    [invitation, invite] = useState("");
  const storage = partner ? "sfPartner" : "sfManager";
  const revision = useRef(0);
  function sample() {
    revision.current++;
    sessionStorage.removeItem(storage);
    auth("");
    invite("");
    set(preview(partner, Date.now()));
  }
  async function load(token: string) {
    const current = ++revision.current;
    wait(true);
    try {
      const report: Report = await request("report", token);
      if (current !== revision.current) return;
      if (Boolean(report.account) !== partner) throw Error("403");
      auth(token);
      sessionStorage.setItem(storage, token);
      set(report);
      fail(false);
    } catch (e) {
      if (current !== revision.current) return;
      if ((e as Error).message === "403" || !data) sample();
      fail(true);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    tick(Date.now());
    const token = location.hash.slice(1) || sessionStorage.getItem(storage);
    if (location.hash) {
      sessionStorage.setItem(storage, token!);
      history.replaceState(null, "", location.pathname);
    }
    if (token) void load(token);
    else sample();
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!key) return;
    const timer = setInterval(() => {
      if (!document.hidden) void load(key);
    }, 30000);
    return () => clearInterval(timer);
  }, [key]);
  const states: Record<string, string> = {
    Pending: "Creating",
    Open: "Unpaid",
    Paid: "Held",
    Refunded: "Refunded",
    Settled: "Settled",
    Expired: "Expired",
  };
  const rows =
    data?.orders.filter(
      (o) =>
        (!state || state === o.status) &&
        (!+range ||
          new Date(o.created).getTime() >= now - Number(range) * 86400000) &&
        [o.ref, o.id, ...o.payouts.flatMap((p) => [p.name, p.account])]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    ) ?? [];
  const info = summary(rows, data?.shop ?? null);
  const metrics = partner
    ? ([
        ["Earned", info.sales, Wallet],
        ["Received", info.settled, ShoppingBag],
        ["Pending", info.held, Clock3],
      ] as const)
    : ([
        ["Net sales", info.sales, ShoppingBag],
        ["Store share", info.merchant, Wallet],
        ["Partners", info.partners, Users],
        ["Held", info.held, Clock3],
      ] as const);
  const alerts = rows.filter((o) => o.blocked || o.delayed);
  async function share(account: string, revoke = false) {
    if (revoke && !confirm("Revoke this partner’s links?")) return;
    try {
      const result = await request("invite", key, { account, revoke });
      invite(revoke ? "Links revoked" : result.url);
    } catch {
      fail(true);
    }
  }
  return (
    <>
      <Header />
      <main className="page wrap reports">
        <div className="pair">
          <h1>{partner ? "My earnings" : "Store dashboard"}</h1>
          <div className="tools">
            {key && (
              <>
                <button
                  aria-label="Refresh"
                  disabled={loading}
                  onClick={() => load(key)}
                >
                  <RefreshCw size={17} />
                </button>
                <button
                  aria-label="Log out"
                  onClick={async () => {
                    try {
                      await request("logout", key, {});
                    } catch {
                      fail(true);
                    } finally {
                      sample();
                    }
                  }}
                >
                  <LogOut size={17} />
                </button>
              </>
            )}
            <button
              className="btn compact"
              disabled={!rows.length}
              onClick={() => download(rows, !key)}
            >
              <Download size={16} />
              Export CSV
            </button>
          </div>
        </div>
        {error && (
          <div role="alert" className="warning">
            Unable to refresh. Check your connection or request a new link.
          </div>
        )}
        {!data ? (
          <p className="lede">Loading…</p>
        ) : (
          <>
            {!key ? (
              <div className="preview">
                <strong>Sample data</strong>
                {partner
                  ? "Open your store’s private invitation to see your earnings."
                  : "For your orders, open WooCommerce → SplitFlow → Open dashboard."}
              </div>
            ) : (
              <p className="lede">
                {short(data.account || data.shop!)} · Stellar Testnet
              </p>
            )}
            <div className="filters">
              <input
                className="control"
                type="search"
                aria-label="Search"
                placeholder="Search by order, name or account"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                className="control"
                value={state}
                onChange={(e) => filter(e.target.value)}
                aria-label="Status"
              >
                <option value="">All statuses</option>
                {Object.entries(states).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                className="control"
                value={range}
                onChange={(e) => period(e.target.value)}
                aria-label="Period"
              >
                <option value="0">All time</option>
                {[7, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
              </select>
            </div>
            <div className="metrics">
              {metrics.map(([title, value, Icon]) => (
                <div className="panel" key={title}>
                  <div className="pair">
                    {title}
                    <Icon size={19} />
                  </div>
                  <strong>{money(value)}</strong> USDC
                </div>
              ))}
            </div>
            {alerts.length > 0 && (
              <p className="warning">
                Check settlement or notification ·{" "}
                {alerts.map((a) => (
                  <button
                    className="link"
                    key={a.id}
                    onClick={() => {
                      expand(a.id);
                      document
                        .getElementById(a.id)
                        ?.scrollIntoView({ block: "center" });
                    }}
                  >
                    #{a.ref || short(a.id)}{" "}
                  </button>
                ))}
              </p>
            )}
            <div className={"insights" + (partner ? " alone" : "")}>
              <Trend rows={rows} shop={data.shop} now={now} />
              {!partner && (
                <div className="panel vendors">
                  <h2>Partners · {info.byWallet.length}</h2>
                  {info.byWallet.map((p) => (
                    <div key={p.account}>
                      <div className="pair">
                        <strong>{p.name}</strong>
                        <b>{money(p.received + p.pending)} USDC</b>
                      </div>
                      <div className="pair">
                        {key ? (
                          <a
                            className="link"
                            title={p.account}
                            href={
                              "https://stellar.expert/explorer/testnet/account/" +
                              p.account
                            }
                            target="_blank"
                            rel="noopener"
                          >
                            {short(p.account)} ↗
                          </a>
                        ) : (
                          <span>{short(p.account)}</span>
                        )}
                        {key && (
                          <div className="tools">
                            <button
                              className="link"
                              onClick={() => share(p.account)}
                            >
                              Invite
                            </button>
                            <button
                              className="link"
                              onClick={() => share(p.account, true)}
                            >
                              Revoke
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {!info.byWallet.length && (
                    <p className="notes">No payments in this period.</p>
                  )}
                  {invitation && (
                    <div>
                      <span role="status">
                        {invitation.startsWith("http")
                          ? "Private link · 24 h. Copy and send only to this partner."
                          : invitation}
                      </span>
                      {invitation.startsWith("http") && (
                        <input
                          aria-label="Invitation"
                          className="control"
                          readOnly
                          onFocus={(e) => e.target.select()}
                          value={invitation}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="panel orders">
              <h2>Activity · {rows.length}</h2>
              {!rows.length && <p className="notes">No matching orders.</p>}
              {rows.map((o) => {
                const open = selected === o.id,
                  seconds = Math.max(0, o.release - Math.floor(now / 1000));
                const outstanding = o.status === "Paid";
                return (
                  <div key={o.id} id={o.id}>
                    <button
                      className="order-row"
                      aria-expanded={open}
                      onClick={() => expand(open ? "" : o.id)}
                    >
                      <b>#{o.ref || short(o.id)}</b>
                      <span>
                        {new Date(o.created).toLocaleDateString("en-US", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                      <span className={"pill " + o.status}>
                        {o.blocked ? "Review" : states[o.status]}
                        {outstanding && seconds > 0
                          ? " · " +
                            (seconds > 3600
                              ? Math.ceil(seconds / 3600) + " h"
                              : seconds + " s")
                          : ""}
                      </span>
                      <strong>{money(displayAmount(o, partner))} USDC</strong>
                      <ChevronDown size={15} />
                    </button>
                    {open && (
                      <div className="detail">
                        <p>{o.items?.join(", ")}</p>
                        {o.blocked && (
                          <p>
                            Repeated settlement failure. The store should check
                            the receiving accounts.
                          </p>
                        )}
                        {o.delayed && <p>WooCommerce notification delayed.</p>}
                        {o.total &&
                          (o.status === "Refunded" ||
                            (o.refunded && o.refunded !== "0")) && (
                            <p>
                              Original sale · {money(o.total)} USDC · Refunded ·{" "}
                              {money(o.refunded || o.total)} USDC
                            </p>
                          )}
                        {outstanding && o.release > 0 && (
                          <p>
                            Scheduled payout ·{" "}
                            {new Date(o.release * 1000).toLocaleString("en-US")}
                          </p>
                        )}
                        {o.payouts.map((p) => (
                          <div className="pair" key={p.account}>
                            <span>
                              {p.name} · {short(p.account)}
                            </span>
                            <b>
                              {o.status === "Refunded"
                                ? "0.00"
                                : money(p.amount)}{" "}
                              USDC
                            </b>
                          </div>
                        ))}
                        <div className="pair">
                          {o.hash && (
                            <a
                              className="link"
                              href={
                                "https://stellar.expert/explorer/testnet/tx/" +
                                o.hash
                              }
                              target="_blank"
                              rel="noopener"
                            >
                              Stellar Expert <ArrowUpRight size={14} />
                            </a>
                          )}
                          {o.woo && data.store && (
                            <a
                              className="link"
                              href={
                                data.store +
                                "/wp-admin/admin.php?page=wc-orders&action=edit&id=" +
                                o.ref
                              }
                            >
                              {outstanding && seconds
                                ? "Refund in WooCommerce"
                                : "Open WooCommerce"}{" "}
                              ↗
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}

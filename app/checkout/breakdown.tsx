import { Scissors, PenTool, Store } from "lucide-react";
import { adjusted, money, example } from "../../shared/money";
import { explorer, type Order } from "./receipt";
export function Breakdown({ order }: { order?: Order }) {
  const list = adjusted(
    order?.plan ?? example("store", "artist", "work"),
    order?.refunded ?? "0",
  );
  const total =
    BigInt(order?.total ?? 200000000) - BigInt(order?.refunded ?? 0);
  return (
    <div className="payout-plan">
      <h3>Payment breakdown</h3>
      {total > 0n && (
        <div className="bar">
          {list.map((p, i) => (
            <div
              key={p.account}
              style={{
                width: (Number(p.amount) / Number(total)) * 100 + "%",
                background:
                  i === list.length - 1
                    ? "var(--purple)"
                    : i === 0
                      ? "#20b49c"
                      : i === 1
                        ? "#ff995b"
                        : "hsl(" + i * 57 + " 60% 45%)",
              }}
            />
          ))}
        </div>
      )}
      {list.map((p, i) => {
        const Icon = [Scissors, PenTool, Store][i];
        return (
          <div className={"row r" + i} key={p.account}>
            {order?.plan ? (
              <a
                className="payee-label"
                style={{ maxWidth: "56%", overflowWrap: "anywhere" }}
                href={explorer + "account/" + p.account}
                title={p.account}
                target="_blank"
                rel="noopener"
              >
                {p.name}
                <small>
                  {p.account.slice(0, 6)}…{p.account.slice(-6)}
                </small>
              </a>
            ) : (
              <>
                <span className="icon">
                  <Icon size={18} />
                </span>
                <b>{i === 2 ? "Tinta Raíz" : p.name}</b>
                <span className="role">
                  {["Production", "Royalty", "Merchant"][i]}
                </span>
              </>
            )}
            <strong>
              {money(p.amount)} <sub>USDC</sub>
            </strong>
          </div>
        );
      })}
      {order?.refunded && order.refunded !== "0" && (
        <p>Returned to buyer · {money(order.refunded)} USDC</p>
      )}
    </div>
  );
}

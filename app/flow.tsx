import { Factory, PenTool, Store, Check, Undo2 } from "lucide-react";
import { money } from "../shared/money";
export function Flow({
  total,
  shares,
  refund = false,
  qty = 1,
}: {
  total: bigint;
  shares: bigint[];
  refund?: boolean;
  qty?: number;
}) {
  const labels = ["Workshop", "Illustrator", "Your store"];
  const paths = [
    "M185 175 H225 Q252 175 252 148 V78 Q252 50 280 50 H343",
    "M185 175 H343",
    "M185 175 H225 Q252 175 252 202 V272 Q252 300 280 300 H343",
  ];
  return (
    <div className={"diagram" + (refund ? " reversed" : "")} aria-live="polite">
      <svg aria-hidden="true" viewBox="0 0 550 350" fill="none">
        {paths.map((d, i) => (
          <g key={i} className={"tone" + i}>
            <path d={d} stroke="currentColor" opacity=".47" strokeWidth="2" />
            <path
              className="flow-dash"
              d={d}
              pathLength="100"
              strokeLinecap="round"
              strokeWidth="4"
              stroke="currentColor"
            />
          </g>
        ))}
      </svg>
      <div className="sale">
        <div className="shirt">
          <img src="/horizon.png" alt="Horizon T-shirt" />
        </div>
        <div>{qty} × Horizon</div>
        <b>
          {money(total)} <small>USDC</small>
        </b>
        <span>
          {refund ? <Undo2 /> : <Check />}
          {refund ? "Refunded" : "Paid"}
        </span>
      </div>
      <span className="hub">
        <img src="/icon.svg" alt="SplitFlow" />
      </span>
      {[Factory, PenTool, Store].map((Icon, i) => (
        <div key={i} className={"payee tone" + i}>
          <span>
            <Icon />
          </span>
          <div>
            {labels[i]}
            <b>
              {money(refund ? 0n : shares[i])} <small>USDC</small>
            </b>
          </div>
        </div>
      ))}
    </div>
  );
}

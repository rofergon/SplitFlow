"use client";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
export function Brand() {
  return (
    <a className="sf-brand" href="/">
      <img src="/icon.svg" alt="" width={35} height={35} />
      SplitFlow
    </a>
  );
}
export function Header() {
  const [expanded, setExpanded] = useState(false);
  const path = usePathname();
  return (
    <header className="top">
      <div className="wrap">
        <Brand />
        <nav className={expanded ? "expanded" : ""}>
          {[
            ["demo", "Simulator"],
            ["dashboard", "Dashboard"],
            ["partners", "Partners"],
            ["docs", "Docs"],
          ].map(([url, title]) => (
            <a
              key={url}
              aria-current={path === "/" + url ? "page" : undefined}
              href={"/" + url}
            >
              {title}
            </a>
          ))}
        </nav>

        <a className="btn compact" href="/checkout">
          Try checkout
          <ArrowUpRight size={16} />
        </a>
        <button
          className="menu"
          aria-expanded={expanded}
          aria-label="Menu"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="wrap foot">
      <span className="network">
        <i /> Stellar Testnet
      </span>
      <span>Test tokens with no monetary value</span>
      <a
        href="https://github.com/rofergon/SplitFlow"
        target="_blank"
        rel="noopener"
      >
        GitHub <ArrowUpRight size={15} />
      </a>
    </footer>
  );
}

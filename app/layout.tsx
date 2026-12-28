import "@fontsource-variable/manrope";
import "./site.css";
export const metadata = {
  title: "SplitFlow · WooCommerce × Stellar",
  description:
    "Split each WooCommerce payment between your store and your partners on Stellar Testnet.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

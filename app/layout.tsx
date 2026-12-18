import "@fontsource-variable/manrope";
import "./style.css";
export const metadata = {
  title: "SplitFlow · Tinta Raíz",
  description: "Split payments on Stellar Testnet",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

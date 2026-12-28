// This test creates a Testnet order and requests a full refund in Chrome.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const base = "http://localhost:3000";
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(120000);
  await page.goto(base + "/demo", { waitUntil: "networkidle" });
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Discount").fill("10");
  await page.getByRole("button", { name: "Pay on Testnet" }).click();
  async function expectButton(name) {
    const button = page.getByRole("button", { name, exact: true });
    const problem = page.locator("main [role=alert]");
    await button.or(problem).first().waitFor();
    if (await problem.isVisible()) throw Error(await problem.innerText());
    return button;
  }
  const pay = await expectButton("Pay 36.00 USDC");
  await page.getByText("20.40", { exact: false }).waitFor();
  console.log("Checkout matches the discounted split.");
  await pay.click();
  const refund = await expectButton("Request a refund");
  console.log("Payment confirmed.");
  await refund.click();
  await page.getByRole("heading", { name: "Payment refunded" }).waitFor();
  await page.getByText("View Stellar receipt").click();
  await page.locator("dialog a").nth(2).waitFor();
  const saved = await page.context().storageState();
  const receipts = JSON.parse(
    saved.origins[0].localStorage.find((r) => r.name === "sfReceipts").value,
  );
  assert.equal(receipts[0].status, "Refunded");
  assert.match(receipts[0].receipt, /^r_[a-f0-9]{64}$/);
  await page.close();
  const again = await browser.newPage({
    storageState: { cookies: [], origins: saved.origins },
  });
  await again.goto(
    base + "/checkout#" + receipts[0].id + "." + receipts[0].receipt,
  );
  await again.getByText("Read-only receipt").waitFor();
  assert.equal(
    await again.getByRole("button", { name: "Request a refund" }).count(),
    0,
  );
  console.log(
    "Refund receipt reopened with read-only access.",
    receipts[0].events.at(-1).hash,
  );
} finally {
  await browser.close();
}

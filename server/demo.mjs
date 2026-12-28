import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const size = { width: 1366, height: 900 };
const page = await browser.newPage({
  viewport: size,
  recordVideo: { dir: "recordings", size },
});
try {
  await page.goto("http://localhost:3000/checkout");
  await page.getByRole("button", { name: "Try the demo" }).click();
  const wait = async (text) => {
    await page
      .getByText(text, { exact: true })
      .first()
      .waitFor({ timeout: 150000 });
    console.log(text);
    await page.waitForTimeout(2600);
  };
  const click = () => page.locator(".cta").click();
  await wait("Confirm your payment");
  await click();
  await wait("Request a refund");
  await click();
  await wait("Payment refunded");
  await page.waitForTimeout(7000);
  await page.locator(".receipt").click();
  await page.waitForTimeout(3500);
  await page.locator("dialog button").click();
  await click();
  await wait("Confirm your payment");
  await click();
  await wait("Request a refund");
  await wait("Payouts complete");
  await page.waitForTimeout(7000);
  await page.locator(".receipt").click();
  await page.waitForTimeout(5000);
  assert.equal(await page.locator("dialog a").count(), 3);
  await page.close();
  await page.video().saveAs("SplitFlow-demo.webm");
} finally {
  await browser.close();
}

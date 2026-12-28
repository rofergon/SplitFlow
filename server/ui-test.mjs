import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_BASE || "http://127.0.0.1:3000";
const errors = [];
const browser = await chromium.launch({
  channel: process.env.TEST_CHROME || "chrome",
});
try {
  await mkdir("test-results", { recursive: true });
  for (const width of [1440, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15000);
    await page.addInitScript(() => localStorage.setItem("sfLanguage", "es"));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400)
        errors.push(r.status() + " " + r.url().split("#")[0]);
    });
    for (const path of [
      "",
      "demo",
      "dashboard",
      "partners",
      "docs",
      "checkout",
    ]) {
      if (path === "checkout")
        await page.route("**/api/config", (route) =>
          route.fulfill({ json: { contract: "example" } }),
        );
      await page.goto(base + "/" + path + (width === 375 ? "?lang=es" : ""), {
        waitUntil: "networkidle",
      });
      assert.equal(await page.locator("html").getAttribute("lang"), "en");
      assert.equal(await page.locator(".lang").count(), 0);
      if (!path)
        await page
          .getByRole("link", { name: "Try checkout" })
          .first()
          .waitFor({ state: "attached" });
      if (path === "docs") await page.getByText("Refunds and timing").waitFor();
      if (path === "checkout")
        await page.getByRole("button", { name: "Try the demo" }).click();
      await page.screenshot({
        path: "test-results/" + (path || "home") + width + ".png",
        fullPage: true,
      });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow at " + path + " " + width,
      );
      if (path === "demo") {
        await page.getByLabel("Quantity").fill("2");
        await page.getByLabel("Discount").fill("10");
        await page.getByText("20.40", { exact: false }).waitFor();
        await page.getByRole("button", { name: "Simulate refund" }).click();
        await page.getByText("Refunded", { exact: true }).waitFor();
        await page.getByLabel("Workshop per unit").fill("99");
        await page.locator("main").getByRole("alert").waitFor();
      }
      if (path === "dashboard" || path === "partners") {
        await page.getByText("Sample data").waitFor();
        await page.getByLabel("Status", { exact: true }).selectOption("Paid");
        assert.equal(await page.locator(".order-row").count(), 2);
        const event = page.waitForEvent("download");
        await page.getByText("Export CSV").click();
        assert.equal((await event).suggestedFilename(), "splitflow-demo.csv");
        await page.locator(".order-row").first().click();
        await page.locator(".detail").waitFor();
      }
      if (path === "checkout") {
        await page.getByText("Confirm your payment").waitFor();
        await page.getByRole("button", { name: "My account" }).click();
        await page.getByText("My receipts", { exact: false }).waitFor();
      }
    }
    console.log("Passed at", width);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

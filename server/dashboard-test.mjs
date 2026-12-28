// Local isolated demo only. Never log passwords or authorization fragments.
import { chromium } from "playwright";
import "dotenv/config";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const shop = "http://localhost:8097";
const host = "http://localhost:3000";
try {
  const page = await browser.newPage({
    viewport: { width: 1320, height: 980 },
  });
  page.setDefaultTimeout(15000);
  await page.goto(shop + "/wp-login.php", { waitUntil: "domcontentloaded" });
  assert.equal(new URL(page.url()).origin, shop);
  assert.equal(
    new URL(await page.locator("#loginform").getAttribute("action"), shop)
      .origin,
    shop,
  );
  await page.locator("#user_login").fill("demo");
  await page.locator("#user_pass").fill(process.env.WP_PASSWORD);
  await page.locator("#wp-submit").click();
  await page.goto(shop + "/wp-admin/admin.php?page=splitflow", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: "Open dashboard", exact: true })
    .click();
  await page.locator(".metrics").waitFor();
  assert.equal(new URL(page.url()).origin, host);
  assert.equal(new URL(page.url()).pathname, "/dashboard");
  assert(!new URL(page.url()).hash);
  assert.equal(await page.locator(".preview").count(), 0);
  console.log("WooCommerce admin to dashboard passed");
  const invite = page.getByRole("button", { name: "Invite" });
  if (await invite.count()) {
    await invite.first().click();
    const href = await page.getByLabel("Invitation").inputValue();
    assert.equal(new URL(href).origin, host);
    const partner = await browser.newPage();
    partner.setDefaultTimeout(15000);
    await partner.goto(href, { waitUntil: "domcontentloaded" });
    await partner.locator(".order-row").first().waitFor();
    assert.equal(await partner.locator(".preview").count(), 0);
    assert.equal(await partner.locator(".vendors").count(), 0);
    assert(!new URL(partner.url()).hash);
    await partner.getByRole("button", { name: "Log out" }).click();
    await partner.locator(".preview").waitFor();
    console.log("Partner session, visible scope and logout passed");
  }
  await page.getByRole("button", { name: "Log out" }).click();
  await page.locator(".preview").waitFor();
  console.log("Merchant logout passed");
} catch (e) {
  console.error(
    (e.message || "").replace(/[a-f0-9]{32,}/g, "[redacted]").slice(0, 300),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}

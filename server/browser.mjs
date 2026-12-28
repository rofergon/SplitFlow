import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 250));
  });
  await p.goto("http://localhost:3000/checkout", { timeout: 90000 });
  await p.getByRole("button",{name:"Try the demo"}).click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "preview.png" });
  await p.locator(".cta").click();
  for (let i = 0; i < 60; i++) {
    await p.waitForTimeout(2000);
    const text = await p.locator(".cta").innerText();
    console.log(text);
    if (await p.locator("p[role=alert]").count()) {
      console.log(await p.locator("p[role=alert]").innerText());
      break;
    }
    if (text.includes("Request")) await p.locator(".cta").click();
    if (text.includes("New order")) break;
  }
} finally {
  await browser.close();
}

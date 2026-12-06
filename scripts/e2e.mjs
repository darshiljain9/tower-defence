import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";
const GAME_URL = `${BASE_URL}/?seed=classic`;
const CHROME =
  process.env.CHROME_PATH ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: process.env.HEADED !== "1",
});

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL - ${name}`);
    console.error(error);
  }
}

const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (error) => errors.push(error.message));

await test("desktop loads and places a tower", async () => {
  await page.goto(GAME_URL, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("canvas.game-canvas");
  await page.getByRole("button", { name: /1\. Repeater/ }).click();
  await page
    .locator("canvas.game-canvas")
    .click({ position: { x: 102, y: 128 } });
  await page.waitForTimeout(400);
  const text = await page.locator("body").innerText();
  assert.match(text, /COINS\s+240/);
  assert.match(text, /Repeater\s+Lv 1/);
  await page.waitForTimeout(2200);
  assert.match(await page.locator("body").innerText(), /Start game/);
  assert.doesNotMatch(await page.locator("body").innerText(), /\d+ active/);
});

await test("wave info, auto-start, pause, resume, restart", async () => {
  await page.getByRole("button", { name: "Wave info" }).first().click();
  await page.waitForTimeout(150);
  assert.match(await page.locator("body").innerText(), /WAVE INTEL/);
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
  await page
    .locator(".wave-control")
    .getByRole("button", { name: "Start game" })
    .click();
  await page.waitForTimeout(2400);
  assert.match(await page.locator("body").innerText(), /\d+ active/);
  const audioState = await page.evaluate(() =>
    window.__coreline.audio.getDebugState(),
  );
  assert.equal(audioState.unlocked, true);
  assert.equal(audioState.music, true);
  await page.locator("header").getByRole("button", { name: "Pause" }).click();
  await page.waitForTimeout(200);
  assert.match(await page.locator("body").innerText(), /Take a breath/);
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Resume" })
    .click();
  await page.locator("header").getByRole("button", { name: "Restart" }).click();
  await page.waitForTimeout(400);
  const text = await page.locator("body").innerText();
  assert.match(text, /COINS\s+300/);
  assert.match(text, /Start game/);
});

await test("local/global score modal falls back gracefully", async () => {
  await page.getByRole("button", { name: "Scores" }).click();
  await page.waitForTimeout(700);
  const text = await page.locator("body").innerText();
  assert.match(text, /LEADERBOARD/);
  assert.match(text, /No scores yet|W\d+/);
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
});

await test("auto-wave toggle switches to manual start", async () => {
  await page.evaluate(() => window.__coreline.loop.setPaused(true));
  await page.getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Auto-start waves" })
    .click();
  assert.equal(
    await page.evaluate(() => {
      const raw = localStorage.getItem("coreline.settings.v1");
      return raw ? JSON.parse(raw).autoWave : null;
    }),
    false,
  );
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
  await page
    .locator(".wave-control")
    .getByRole("button", { name: "Start game" })
    .click();
  await page.waitForTimeout(2300);
  assert.doesNotMatch(await page.locator("body").innerText(), /\d+ active/);
  const start = page.locator(".wave-control").getByRole("button", {
    name: "Start wave",
  });
  assert.equal(await start.count(), 1);
  await start.click();
  await page.waitForTimeout(500);
  assert.match(await page.locator("body").innerText(), /\d+ active/);
  await page.getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Auto-start waves" })
    .click();
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
});

await test("auto-pause setting persists and controls focus behavior", async () => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(150);
  assert.match(await page.locator("body").innerText(), /Focus behavior/);
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Auto-pause on focus loss" })
    .click();
  assert.equal(
    await page.evaluate(() => {
      const raw = localStorage.getItem("coreline.settings.v1");
      return raw ? JSON.parse(raw).autoPause : null;
    }),
    false,
  );
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(250);
  assert.doesNotMatch(await page.locator("body").innerText(), /Take a breath/);

  await page.getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Auto-pause on focus loss" })
    .click();
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Close" })
    .click();
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(250);
  assert.match(await page.locator("body").innerText(), /Take a breath/);
  await page
    .locator(".overlay-card")
    .getByRole("button", { name: "Resume" })
    .click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
});

await test("mobile layout fits and touch places a tower", async () => {
  const mobile = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  mobile.on("pageerror", (error) => errors.push(error.message));
  await mobile.goto(GAME_URL, { waitUntil: "networkidle" });
  const dims = await mobile.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(dims.scrollWidth <= dims.innerWidth, JSON.stringify(dims));
  await mobile.getByRole("button", { name: /1\. Repeater/ }).click();
  await mobile
    .locator("canvas.game-canvas")
    .tap({ position: { x: 444, y: 234 } });
  await mobile.waitForTimeout(400);
  assert.match(await mobile.locator("body").innerText(), /COINS\s+240/);
  assert.doesNotMatch(
    await mobile.locator("body").innerText(),
    /Turn to landscape/,
  );
  await mobile.close();
});

await test("no page errors", async () => {
  assert.deepEqual(errors, []);
});

await browser.close();
if (failures > 0) {
  console.error(`${failures} functional test(s) failed`);
  process.exit(1);
}
console.log("functional e2e passed");

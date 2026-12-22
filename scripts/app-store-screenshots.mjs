// Takes App Store screenshots of the iOS build in a headless browser the size
// of each device. Run after `npm run build:native`:
//
//   npm run ios:shots                    # serves ./out and shoots every size
//   npm run ios:shots -- --only ipad     # just the sizes whose name has "ipad"
//   npm run ios:shots -- --url http://localhost:3002   # or shoot a running dev server
//
// Writes PNGs (no alpha, as App Store Connect requires) to
// assets/ios/screenshots/<size>/. The play is driven by random key presses,
// so every run gives a slightly different board; re-run until you like them.

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

// Logical size × scale gives the pixel sizes App Store Connect accepts.
const SIZES = [
  { name: "6.9in-1320x2868", width: 440, height: 956, scale: 3 },
  { name: "6.5in-1242x2688", width: 414, height: 896, scale: 3 },
  { name: "6.3in-1206x2622", width: 402, height: 874, scale: 3 },
  // One iPad size is enough: App Store Connect scales it down for the others.
  { name: "ipad-13in-2064x2752", width: 1032, height: 1376, scale: 2 },
  { name: "ipad-13in-landscape-2752x2064", width: 1376, height: 1032, scale: 2 },
];

const args = process.argv.slice(2);
const urlArg = args.includes("--url") ? args[args.indexOf("--url") + 1] : null;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const outRoot = resolve("assets/ios/screenshots");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".txt": "text/plain" };

function serveOut() {
  const root = resolve("out");
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => server.listen(0, () => ok(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function dropPieces(page, n) {
  for (let i = 0; i < n; i++) {
    for (let r = Math.floor(Math.random() * 4); r > 0; r--) await page.keyboard.press("ArrowUp");
    const dir = Math.random() < 0.5 ? "ArrowLeft" : "ArrowRight";
    for (let m = Math.floor(Math.random() * 6); m > 0; m--) await page.keyboard.press(dir);
    await page.keyboard.press("Space");
    await sleep(650);
  }
}

async function shoot(baseUrl, size) {
  const dir = join(outRoot, size.name);
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch(process.env.CH ? { executablePath: process.env.CH } : {});
  const page = await browser.newPage({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
    isMobile: true,
    hasTouch: true,
  });
  const snap = async (file) => {
    await page.screenshot({ path: join(dir, file), omitBackground: false });
    console.log("  ", size.name, file);
  };
  const button = (text) => page.locator("button", { hasText: text }).first();

  // shoot with the full game unlocked, so every mode opens
  await page.addInitScript(() => { window.__store = { owned: true, next: "purchased", price: "£3.99" }; });
  await page.goto(baseUrl);
  await sleep(1500);
  await button("Skip").click(); // the first-launch screens
  await sleep(400);
  await snap("01-menu.png");

  await button("ZEN").click();
  await sleep(800);
  await dropPieces(page, 28);
  await sleep(400);
  await snap("02-zen-play.png");

  await page.getByLabel("Pause").click();
  await sleep(400);
  await snap("03-pause.png");
  await button("End game").click();
  await sleep(800);
  // A first run usually makes the top five, which asks for initials before
  // the menu. Step through whatever comes up until the main menu is back.
  for (let i = 0; i < 6 && !(await button("PUZZLE").isVisible()); i++) {
    for (const t of ["Sign it", "Submit", "Menu", "Back"]) {
      if (await button(t).isVisible()) { await button(t).click(); break; }
    }
    await sleep(500);
  }

  await button("PUZZLE").click();
  await sleep(400);
  await snap("04-puzzles.png");
  await page.locator(".overlay .mode-btn").first().click();
  await sleep(800);
  await dropPieces(page, 10);
  await snap("05-puzzle-play.png");

  await browser.close();
}

const server = urlArg ? null : await serveOut();
const baseUrl = urlArg ?? `http://localhost:${server.address().port}/`;
for (const size of SIZES.filter((s) => s.name.includes(only))) await shoot(baseUrl, size);
server?.close();
console.log(`Saved to ${outRoot}`);

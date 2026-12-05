// Web preview check: open a screen of the Expo web export at phone size and
// print what is on it as text. See docs/web-preview.md.
//
// Build first:   npx expo export -p web --output-dir dist
// Then:          node scripts/web-preview/check.mjs /paper-preview
//
// Options:
//   --dist=DIR          export folder (default: dist)
//   --shot=FILE.png     also save ONE screenshot (keep it to 1-2 per check)
//   --full              screenshot the whole scrollable page, not just the viewport
//   --tree              print the accessibility tree instead of plain text
//   --wait=MS           extra wait after load (default 1500)
//   --click="Text"      click the element with this exact text before reading
//                       (repeatable, applied in order)
//   --dark              emulate dark mode
//   --login             sign in first with WEB_PREVIEW_EMAIL / WEB_PREVIEW_PASSWORD
//                       (a TEST account only, with Federico's OK). The session is
//                       kept in DIST/.web-preview-auth.json so later runs reuse it.
//
// Reads only. It serves files locally; the app itself may still call Appwrite
// for reads (no one is signed in, so screens behind login show the sign-in).
import { createServer } from "node:http"
import { readFile, stat } from "node:fs/promises"
import { extname, join, normalize, resolve } from "node:path"
import { createRequire } from "node:module"

const args = process.argv.slice(2)
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
const value = (name, fallback) => {
  const f = flag(name)
  return f && f.includes("=") ? f.slice(f.indexOf("=") + 1) : fallback
}
const route = args.find((a) => !a.startsWith("--")) ?? "/"
const dist = resolve(value("dist", "dist"))
const shot = value("shot", null)
const waitMs = Number(value("wait", "1500"))
const clicks = args.filter((a) => a.startsWith("--click=")).map((a) => a.slice(8))

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2",
  ".mp4": "video/mp4", ".gif": "image/gif", ".webp": "image/webp",
}

async function fileFor(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^(\.\.[/\\])+/, "")
  const candidates = [join(dist, clean), join(dist, clean + ".html"), join(dist, clean, "index.html")]
  for (const c of candidates) {
    try {
      if ((await stat(c)).isFile()) return c
    } catch {}
  }
  return join(dist, "+not-found.html")
}

const server = createServer(async (req, res) => {
  try {
    const file = await fileFor(req.url ?? "/")
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" })
    res.end(await readFile(file))
  } catch (e) {
    res.writeHead(500)
    res.end(String(e))
  }
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const base = `http://localhost:${server.address().port}`

// Playwright is preinstalled in the cloud environment, not a project dependency.
let chromium
try {
  ;({ chromium } = createRequire(import.meta.url)("playwright"))
} catch {
  console.error("Playwright not found. In the cloud it is preinstalled; locally run: npm i -g playwright && npx playwright install chromium")
  process.exit(1)
}

const statePath = join(dist, ".web-preview-auth.json")
const savedState = flag("login") ? await stat(statePath).then(() => statePath, () => undefined) : undefined

const browser = await chromium.launch()
const context = await browser.newContext({
  storageState: savedState,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  colorScheme: flag("dark") ? "dark" : "light",
})
const page = await context.newPage()
const problems = []
// React #418 is a hydration mismatch from the static export (app.json web.output
// "static"): React re-renders on the client, so it is harmless here.
page.on("pageerror", (e) => !e.message.includes("#418") && problems.push(`page error: ${e.message}`))
page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 300)}`))

if (flag("login") && !savedState) {
  const email = process.env.WEB_PREVIEW_EMAIL
  const password = process.env.WEB_PREVIEW_PASSWORD
  if (!email || !password) {
    console.error("--login needs WEB_PREVIEW_EMAIL and WEB_PREVIEW_PASSWORD (test account only).")
    process.exit(1)
  }
  await page.goto(base + "/auth", { waitUntil: "networkidle" })
  await page.getByPlaceholder("email").fill(email)
  await page.getByPlaceholder("password").fill(password)
  await page.getByText("Sign In", { exact: true }).click()
  await page.waitForTimeout(4000)
  // Skip the first-visit intro by setting its local "seen" flag in this browser
  // only (AsyncStorage on web is localStorage; no Appwrite write).
  await page.evaluate(() => localStorage.setItem("hasSeenOnboarding", "true"))
  await context.storageState({ path: statePath })
}

await page.goto(base + route, { waitUntil: "networkidle" })
await page.waitForTimeout(waitMs)
for (const text of clicks) {
  await page.getByText(text, { exact: true }).first().click()
  await page.waitForTimeout(800)
}

console.log(`# ${route}  (390x844${flag("dark") ? ", dark" : ""}, url now ${page.url().replace(base, "")})\n`)
if (flag("tree")) {
  console.log(await page.locator("body").ariaSnapshot())
} else {
  console.log((await page.locator("body").innerText()).replace(/\n{3,}/g, "\n\n").trim())
}
if (shot) {
  await page.screenshot({ path: shot, fullPage: !!flag("full") })
  console.log(`\n[screenshot saved: ${shot}]`)
}
if (problems.length) console.log("\n## Errors\n" + [...new Set(problems)].slice(0, 15).join("\n"))

await browser.close()
server.close()

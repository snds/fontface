// A headless Chromium for the screenshot bench (shoot.mjs), driven over the DevTools protocol
// through a pipe: no port, no npm package. It uses the chrome-headless-shell that Playwright
// keeps in its cache (the newest one), or the binary FONTFACE_SCREENS_BROWSER names.
//
// Every request the page makes is answered here (`serve`), so nothing reaches the network.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The browser binary: FONTFACE_SCREENS_BROWSER, or the newest Playwright headless shell. */
export function findBrowser() {
  const named = process.env.FONTFACE_SCREENS_BROWSER;
  if (named) {
    if (!fs.existsSync(named)) throw new Error(`FONTFACE_SCREENS_BROWSER is set to ${named}, which doesn't exist.`);
    return named;
  }
  const cache = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const builds = (fs.existsSync(cache) ? fs.readdirSync(cache) : [])
    .map((name) => ({ name, revision: Number(/^chromium_headless_shell-(\d+)$/.exec(name)?.[1]) }))
    .filter((b) => b.revision)
    .sort((a, b) => b.revision - a.revision);
  for (const { name } of builds) {
    const dir = path.join(cache, name);
    for (const sub of fs.readdirSync(dir).filter((d) => d.startsWith("chrome-headless-shell-"))) {
      const bin = path.join(dir, sub, "chrome-headless-shell");
      if (fs.existsSync(bin)) return bin;
    }
  }
  throw new Error(
    `No headless Chromium found under ${cache}/chromium_headless_shell-*. ` +
      "Install one with `npx playwright install chromium-headless-shell`, or set FONTFACE_SCREENS_BROWSER to a Chromium binary.",
  );
}

/**
 * Starts the browser with one page. `serve(url)` answers each request the page makes:
 * `{ status, type, body }` (body a Buffer or string), or null for a 404.
 */
export async function launch({ serve }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fontface-screens-profile-"));
  const proc = spawn(
    findBrowser(),
    [
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      // The page is our own build and every request is answered here, so Chromium's own
      // sandbox adds nothing (and can't start inside some sandboxed shells).
      "--no-sandbox",
      "--hide-scrollbars",
      "--force-color-profile=srgb",
      "--no-first-run",
      "--no-default-browser-check",
      "--mute-audio",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
  );
  let stderr = "";
  proc.stdio[2].on("data", (d) => (stderr = (stderr + d).slice(-4000)));
  const exited = new Promise((resolve) => proc.on("exit", resolve));

  const toBrowser = proc.stdio[3];
  const fromBrowser = proc.stdio[4];
  let buffered = "";
  let nextId = 1;
  const pending = new Map();
  const listeners = [];
  fromBrowser.on("data", (chunk) => {
    buffered += chunk.toString();
    let end;
    while ((end = buffered.indexOf("\0")) >= 0) {
      const msg = JSON.parse(buffered.slice(0, end));
      buffered = buffered.slice(end + 1);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject, method } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
      } else for (const l of listeners) l(msg);
    }
  });
  exited.then(() => {
    for (const { reject } of pending.values()) reject(new Error(`The browser quit.\n${stderr}`));
    pending.clear();
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject, method });
      toBrowser.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);

  const logs = [];
  let loaded = () => {};
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.consoleAPICalled") {
      const text = m.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
      logs.push({ level: m.params.type, text });
    } else if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      logs.push({ level: "exception", text: d.exception?.description ?? d.text });
    } else if (m.method === "Page.loadEventFired") {
      loaded();
    } else if (m.method === "Fetch.requestPaused") {
      answer(m.params).catch((e) => logs.push({ level: "error", text: `serving ${m.params.request.url}: ${e.message}` }));
    }
  });

  async function answer({ requestId, request }) {
    const found = await serve(request.url);
    if (!found) {
      logs.push({ level: "error", text: `404 ${request.url}` });
      return call("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
    }
    const body = Buffer.isBuffer(found.body) ? found.body : Buffer.from(found.body);
    await call("Fetch.fulfillRequest", {
      requestId,
      responseCode: found.status ?? 200,
      responseHeaders: [
        { name: "Content-Type", value: found.type },
        { name: "Cache-Control", value: "no-store" },
      ],
      body: body.toString("base64"),
    });
  }

  await call("Runtime.enable");
  await call("Page.enable");
  await call("Fetch.enable", { patterns: [{ urlPattern: "*" }] });

  const page = {
    logs,
    /** Window size in CSS pixels, and how many device pixels each one is. */
    size: (width, height, scale) => call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false }),
    /** Media features (prefers-color-scheme and the like) as `{ name: value }`. */
    media: (features) => call("Emulation.setEmulatedMedia", { features: Object.entries(features).map(([name, value]) => ({ name, value })) }),
    userAgent: (userAgent) => call("Emulation.setUserAgentOverride", { userAgent }),
    timezone: (timezoneId) => call("Emulation.setTimezoneOverride", { timezoneId }),
    locale: (locale) => call("Emulation.setLocaleOverride", { locale }),
    /** Forgets what the page kept (localStorage and the like), so each shot starts fresh. */
    clearStorage: (origin) => call("Storage.clearDataForOrigin", { origin, storageTypes: "all" }),
    async goto(url) {
      const done = new Promise((resolve) => (loaded = resolve));
      await call("Page.navigate", { url });
      await done;
    },
    async eval(expression) {
      const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async screenshot(file) {
      const r = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      fs.writeFileSync(file, Buffer.from(r.data, "base64"));
    },
    mouse: (type, x, y, button = "none", clickCount = 0, modifiers = 0) => call("Input.dispatchMouseEvent", { type, x, y, button, clickCount, modifiers }),
    async click(x, y, { button = "left", count = 1, modifiers = 0 } = {}) {
      await page.mouse("mouseMoved", x, y);
      for (let n = 1; n <= count; n++) {
        await page.mouse("mousePressed", x, y, button, n, modifiers);
        await page.mouse("mouseReleased", x, y, button, n, modifiers);
      }
    },
    /** A key press: `key` and `code` as KeyboardEvent has them, `keyCode` for Windows. Modifiers:
     *  1 Alt, 2 Ctrl, 4 Meta (Cmd), 8 Shift. */
    async key(key, code, keyCode, modifiers = 0) {
      await call("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: keyCode, modifiers });
      await call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, modifiers });
    },
    async close() {
      await send("Browser.close").catch(() => {});
      await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))]);
      proc.kill();
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
  return page;
}

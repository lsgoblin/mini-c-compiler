import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({ server: { port: 5178, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" },
  );
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  page.setDefaultTimeout(4000);
  await page.route("**/*", (r) =>
    new URL(r.request().url()).hostname === "127.0.0.1"
      ? r.continue()
      : r.abort(),
  );
  await page.goto("http://127.0.0.1:5178/");
  const issue = page.locator(".issue");
  const area = page.locator("textarea");
  const sample = (name) => page.locator("select").selectOption({ label: name });
  await page.locator(".picked").waitFor();
  assert.equal(await page.locator(".production").count(), 37);
  await page.screenshot({ path: "dist/desktop.png" });
  for (const key of ["缺少分号", "缺少右花括号"]) {
    await sample(key);
    await issue.click();
    assert.equal(
      await area.evaluate((n) => n.selectionStart),
      (await area.inputValue()).length,
    );
    assert.equal(
      await page.locator(".tokens code").last().textContent(),
      "EOF",
    );
    assert.equal(await page.locator("details").count(), 1);
  }
  await area.fill("int x;");
  await page.locator(".run").click();
  assert.equal(await issue.count(), 0);
  assert.equal(await page.locator("details").count(), 3);
  await sample("未知符号");
  await issue.click();
  assert.match(
    await area.evaluate((n) =>
      n.value.slice(n.selectionStart, n.selectionStart + 30),
    ),
    /"id": 13/,
  );
  await sample("删除第 13 条");
  await issue.click();
  assert.equal(await area.evaluate((n) => n.selectionStart), 6);
  await page.getByText("恢复默认").click();
  await page.getByText("生成分析器", { exact: true }).click();
  await page.locator(".run").click();
  assert.equal(await issue.count(), 0);
  const mounted = await page.evaluate(async () => {
    const { grammar, diagnostics } = await import("/src/index.ts");
    const { createHost } = await import("/src/host.ts");
    const clicks = [];
    const host = createHost((...args) => clicks.push(args));
    const state = {
      ...host.get(),
      failure: {
        ok: false,
        diagnostics: ["lexer.json", "unknown"].map((file) => ({
          file,
          message: "test",
          stage: "lexer",
          start: null,
        })),
        conflicts: [
          {
            state: 1,
            lookahead: "else",
            chosen: null,
            candidates: [],
            reason: "unresolved",
          },
        ],
      },
    };
    host.get = () => state;
    const roots = [
      document.createElement("div"),
      document.createElement("div"),
    ];
    document.body.append(...roots);
    const dispose = [grammar(roots[0], host), diagnostics(roots[1], host)];
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const text = roots[0].innerText;
    roots[1].querySelectorAll("button").forEach((btn) => btn.click());
    dispose.forEach((fn) => fn());
    const empty = roots.every((el) => !el.childNodes.length);
    roots.forEach((el) => el.remove());
    return { clicks, text, empty };
  });
  assert.match(mounted.text, /未解决/);
  assert.deepEqual(mounted.clicks, [["lexer.json", null]]);
  assert.ok(mounted.empty);
  await page.setViewportSize({ width: 375, height: 800 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await page.screenshot({ path: "dist/mobile.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log("Chrome 桌面、窄屏、诊断定位及恢复通过");
} finally {
  await browser?.close();
  await server.close();
}

import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { serve } from "./server.ts";

const dir = mkdtempSync(join(tmpdir(), "mini-c-web-e2e-"));
const read = (path: string) => readFileSync(path, "utf8");
const cli = (...args: string[]) => execFileSync(process.execPath, args);
cli(
  "../../build/src/cli.js",
  "generate",
  "--lexer",
  "../../rules/lexer.json",
  "--grammar",
  "../../rules/grammar.json",
  "--out",
  dir + "/tables",
);
cli(
  dir + "/tables/analyze.mjs",
  "compile",
  "--source",
  "../shared/samples/sum.mc",
  "--out",
  dir + "/cli",
);
const close = await serve(5181);
try {
  const browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    page.setDefaultTimeout(6000);
    const base = "http://127.0.0.1:5181";
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      errors.push(url.href);
      return route.abort();
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const click = (name: string) => button(name).click();
    const key = (text: string) => page.keyboard.press(text);
    const shot = (name: string) =>
      page.screenshot({ path: dir + "/" + name + ".png", fullPage: true });
    const issue = page.locator(".grammar-ui .issue");
    const status = (s: string) =>
      page.locator('[data-status="' + s + '"]').waitFor();
    async function run(op = "compile", ok = true) {
      const response = page.waitForResponse(base + "/api/" + op);
      await page.getByTestId("run-" + op).click();
      const result = await (await response).json();
      assert.equal(
        result.ok,
        ok,
        JSON.stringify(result.diagnostics ?? result.tokens),
      );
      await status(
        !ok ? "failure" : op === "generate" ? "generated" : "success",
      );
      return result;
    }
    async function edit(text: string, file = "source") {
      await page.locator('[id="mc-editor-tab-' + file + '"]').click();
      await page
        .locator(".monaco-editor .view-lines")
        .click({ position: { x: 15, y: 10 } });
      await key("ControlOrMeta+a");
      await key("Backspace");
      await page.keyboard.insertText(text);
    }
    await page.goto(base);
    await page.locator("[data-load-state=ready]").waitFor();
    await click("hello");
    const initial = await run("generate");
    assert.equal(initial.conflicts[0].lookahead, "else");
    const { tokens } = await run("scan");
    assert.equal(tokens.length, 11);
    assert.equal(
      tokens.filter((t: { kind: string }) => t.kind === "EOF").length,
      1,
    );
    await click("词法");
    assert.equal(await page.getByTestId("token-row").count(), 11);
    await page.getByTestId("token-row").nth(1).press("Enter");
    await page.keyboard.insertText("z");
    assert.equal((await run("scan")).tokens[1].lexeme, "zx");
    await page
      .locator(".file-lexer-code")
      .fill(
        read("../../rules/lexer.json").replace(
          '"pattern": "read"',
          '"pattern": "input"',
        ),
      );
    await edit("int x; input(x);");
    await run("generate");
    assert.equal((await run()).ast.statements[1].kind, "Read");
    await click("恢复默认规则");
    await run("generate");
    await edit("read(x);");
    assert.equal((await run()).ast.statements[0].kind, "Read");
    console.log("通过 11 Token、键盘定位、词法规则变更及恢复");
    const grammar = JSON.parse(read("../../rules/grammar.json"));
    grammar.productions.splice(12, 1);
    await edit(JSON.stringify(grammar), "grammar.json");
    const good = await run("generate");
    await edit("int x;");
    await run();
    await edit("int x = 1;");
    assert.equal(await page.locator("[data-artifact]:enabled").count(), 0);
    assert.deepEqual(
      (await run("compile", false)).diagnostics[0].start,
      [1, 7],
    );
    await click("文法");
    await click("恢复默认");
    await run("generate");
    await run();
    grammar.productions[0].rhs = ["UNKNOWN"];
    await edit(JSON.stringify(grammar, null, 2), "grammar.json");
    await run("generate", false);
    await key("Alt+1");
    await issue.click();
    await page.locator('[data-active-file="grammar.json"]').waitFor();
    const old = await page.request.post(base + "/api/compile", {
      data: { generationId: good.generationId, source: "int x;" },
    });
    assert.equal((await old.json()).ok, true);
    await click("恢复默认规则");
    await run("generate");
    for (const [source, fix, col] of [
      ["int x", ";", 6],
      ["{ int x;", "}", 9],
      ["int x;@", "", 7],
    ] as const) {
      await edit(source);
      if (fix === "}") await key("Delete"); // Remove Monaco’s automatic closing brace.
      const fail = await run("compile", false);
      assert.deepEqual(fail.diagnostics[0].start, [1, col]);
      if (fix) assert.equal(fail.tokens.at(-1).kind, "EOF");
      assert.equal(
        await page
          .locator("[data-testid=ast-json],[data-testid=compiler-tac]")
          .count(),
        0,
      );
      await key("Alt+2");
      await issue.click();
      await page.locator("[data-active-file=source]").waitFor();
      if (fix) await page.keyboard.insertText(fix);
      else await key("Delete");
      await run();
      assert.equal(await issue.count(), 0);
    }
    console.log(
      "通过第 13 条、未知符号、批次保护、非法字符和两种 EOF 光标修复",
    );
    await click("文件");
    await click("sum.mc");
    await run();
    const tabHeight = async () =>
      (await page.locator(".mc-result-tabs").boundingBox())?.height ?? 0;
    assert.ok((await tabHeight()) >= 30, "AST JSON 结果页签被压缩");
    await page.getByRole("tab", { name: "AST SVG" }).click();
    await page.getByTestId("ast-svg-image").waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLImageElement>("[data-testid=ast-svg-image]")
          ?.naturalWidth,
    );
    await click("代码与导出");
    await shot("sum");
    for (const name of [
      "tokens.json",
      "ast.json",
      "ast.svg",
      "cfg.svg",
      "tac.txt",
    ]) {
      const download = page.waitForEvent("download");
      await page.locator('[data-artifact="' + name + '"]').click();
      const file = await download;
      assert.equal(file.suggestedFilename(), name);
      await file.saveAs(dir + "/" + name);
      assert.ok(
        read(dir + "/" + name) === read(dir + "/cli/" + name),
        name + " 与 CLI 不一致",
      );
    }
    console.log("通过五份下载与 CLI 逐字节比对");
    await page.getByRole("tab", { name: "Tokens" }).click();
    assert.ok((await tabHeight()) >= 30, "Tokens 结果页签被压缩");
    await page.getByRole("tab", { name: "AST SVG" }).click();
    const gate = Promise.withResolvers<void>();
    const captured = page.waitForRequest(base + "/api/compile");
    await page.route(
      "**/api/compile",
      async (route) => {
        const actual = await route.fetch();

        await gate.promise;
        await route.fulfill({ response: actual });
      },
      { times: 1 },
    );
    await key("Control+Enter");
    await captured;
    await edit("int latest;");
    await run("scan");
    const late = page.waitForResponse(base + "/api/compile");
    gate.resolve();
    await late;
    await page.waitForLoadState("networkidle");
    assert.equal(
      await page.locator('[data-artifact="ast.json"]').isDisabled(),
      true,
    );
    await click("文法");
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("narrow");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent("pagehide")),
    );
    await page.locator(".mc-workbench").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    console.log("通过乱序响应、窄屏及外部请求检查", browser.version(), dir);
  } finally {
    await browser.close();
  }
} finally {
  await close();
}

import { expect, test, type Page } from "@playwright/test";

const modifier = process.platform === "darwin" ? "Meta" : "Control";

async function openWorkbench(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("mc-workbench")).toBeVisible();
  await expect(page.locator(".mc-editor-surface")).toHaveAttribute(
    "data-load-state",
    "ready",
    { timeout: 30_000 },
  );
  await expect(page.locator(".monaco-editor")).toBeVisible();
}

async function replaceSource(page: Page, text: string) {
  const editor = page.locator(".monaco-editor .view-lines");
  await editor.click();
  await page.keyboard.press(`${modifier}+A`);
  await page.keyboard.insertText(text);
}

async function expectResultTabsFullHeight(page: Page) {
  await expect
    .poll(
      async () =>
        (await page.locator(".mc-result-tabs").boundingBox())?.height ?? 0,
    )
    .toBeGreaterThan(30);
}

async function generateAndCompile(page: Page) {
  await page.getByTestId("run-generate").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "generated",
  );
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "success",
    { timeout: 30_000 },
  );
}

test("opens the sample, compiles with the real local service and loads isolated AST SVG", async ({
  page,
}) => {
  const requests: string[] = [];
  const pageErrors: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await openWorkbench(page);
  const status = page.getByTestId("workbench-status");
  await expect(status).toHaveAttribute("data-status", "ungenerated");
  await expect(page.getByTestId("run-scan")).toBeDisabled();
  await expect(page.getByTestId("run-compile")).toBeDisabled();
  await expect(page.locator("[data-testid^=preview-panel-]")).toHaveCount(5);

  await generateAndCompile(page);
  await expectResultTabsFullHeight(page);
  await expect(page.getByTestId("ast-json")).toContainText(
    '"kind": "Program"',
  );
  await expect(page.getByTestId("ast-json")).toContainText('"kind": "While"');

  await page.getByRole("tab", { name: "AST SVG" }).click();
  await expectResultTabsFullHeight(page);
  const image = page.getByTestId("ast-svg-image");
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate(
        (node) =>
          (node as HTMLImageElement).complete &&
          (node as HTMLImageElement).naturalWidth > 0,
      ),
    )
    .toBe(true);
  await expect(image).toHaveAttribute("src", /^blob:/);
  expect(
    await page.getByTestId("ast-svg-panel").locator("svg").count(),
  ).toBe(0);

  await page.getByRole("tab", { name: "Tokens" }).click();
  await expectResultTabsFullHeight(page);
  await expect(page.locator(".mc-token-table tbody")).toContainText("EOF");
  expect(
    requests.filter((url) => /^https?:\/\//.test(url)).every((url) =>
      url.startsWith("http://127.0.0.1:5173/"),
    ),
  ).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("edits, marks stale, locates a syntax error, retains tokens and repairs the AST", async ({
  page,
}) => {
  await openWorkbench(page);
  await generateAndCompile(page);

  await replaceSource(page, "int x = ;\n");
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "stale",
  );
  await expect(page.getByTestId("stale-banner")).toContainText("过期结果");
  await expect(page.getByTestId("ast-json")).toBeVisible();

  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "failure",
  );
  await expect(page.getByTestId("failure-details")).toBeVisible();
  await expect(page.getByTestId("ast-json")).toHaveCount(0);
  await expect(page.getByTestId("failure-tokens")).toContainText("EOF");
  await expect(page.getByTestId("failure-tokens").locator("tbody tr")).toHaveCount(
    5,
  );

  const diagnostic = page.locator(".mc-diagnostic-action");
  await expect(diagnostic).toContainText("parse · source · 1:9");
  await diagnostic.click();
  await expect(page.getByTestId("mc-workbench")).toHaveAttribute(
    "data-active-file",
    "source",
  );
  // Monaco can use EditContext or a textarea. Check the actual insertion point.
  await page.keyboard.insertText("1");
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "success",
  );
  await expect(page.getByTestId("failure-details")).toHaveCount(0);
  await expect(page.getByTestId("ast-json")).toContainText('"name": "x"');
  await expect(page.getByTestId("ast-json")).toContainText('"lexeme": "1"');
});

test("requires regeneration after a rule edit and supports keyboard tab switching", async ({
  page,
}) => {
  await openWorkbench(page);
  await page.getByTestId("run-generate").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "generated",
  );

  const lexerTab = page.getByRole("tab", { name: /词法规则/ });
  await lexerTab.click();
  await expect(page.getByTestId("mc-workbench")).toHaveAttribute(
    "data-active-file",
    "lexer.json",
  );
  const editor = page.locator(".monaco-editor .view-lines");
  await editor.click();
  await page.keyboard.press(`${modifier}+End`);
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "stale",
  );
  await expect(page.getByTestId("run-scan")).toBeDisabled();
  await expect(page.getByTestId("run-compile")).toBeDisabled();

  await page.getByTestId("run-generate").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "generated",
  );
  await expect(page.getByTestId("run-compile")).toBeEnabled();

  await lexerTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("mc-workbench")).toHaveAttribute(
    "data-active-file",
    "grammar.json",
  );
  await expect(
    page.getByRole("tab", { name: /文法规则/ }),
  ).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press(`${modifier}+Enter`);
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "success",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("ast-json")).toBeVisible();

  const astJsonTab = page.getByRole("tab", { name: "AST JSON" });
  await astJsonTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "AST SVG" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("Alt+1");
  await expect(page.getByTestId("mc-workbench")).toHaveAttribute(
    "data-active-file",
    "source",
  );
});

test("keeps all controls inside a narrow 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkbench(page);
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport);
  expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.viewport);
  const box = await page.getByTestId("mc-workbench").boundingBox();
  expect(box?.width ?? 9999).toBeLessThanOrEqual(390);

  await generateAndCompile(page);
  await expect(page.getByTestId("ast-json")).toBeVisible();
  await expect(page.locator("[data-testid^=preview-panel-]")).toHaveCount(5);
});

test("reports a Monaco local chunk failure while generation and results still work", async ({
  page,
}) => {
  await page.route("**/src/monaco-runtime.ts*", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByTestId("mc-workbench")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    "编辑器加载失败",
    { timeout: 30_000 },
  );
  await generateAndCompile(page);
  await expect(page.getByTestId("ast-json")).toContainText(
    '"kind": "Program"',
  );
});

test("previews failure, delayed and out-of-order responses without publishing stale data", async ({
  page,
}) => {
  await openWorkbench(page);
  const mode = page.getByLabel("预览响应模式");

  await page.getByTestId("run-generate").click();
  await expect(page.getByTestId("run-compile")).toBeEnabled();
  await mode.selectOption("failure");
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("failure-details")).toContainText(
    "预览响应：compile 请求返回失败",
  );

  await mode.selectOption("delay");
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "busy",
  );
  await expect(page.getByTestId("run-compile")).toBeDisabled();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "success",
    { timeout: 5_000 },
  );

  await replaceSource(page, "int x = 1; write(x);\n");
  await mode.selectOption("out-of-order");
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "busy",
  );

  await replaceSource(page, "int y = 2; write(y);\n");
  await expect(page.getByTestId("run-compile")).toBeEnabled();
  await page.getByTestId("run-compile").click();
  await expect(page.getByTestId("workbench-status")).toHaveAttribute(
    "data-status",
    "success",
    { timeout: 5_000 },
  );
  await expect(page.getByTestId("ast-json")).toContainText('"name": "y"');

  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("ast-json")).toContainText('"name": "y"');
  await expect(page.getByTestId("ast-json")).not.toContainText('"name": "x"');
});

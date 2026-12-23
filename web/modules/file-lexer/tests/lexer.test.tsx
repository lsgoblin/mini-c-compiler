import { describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { tokens as helloTokens } from "../../../../tests/fixtures/hello.ts";
import { lexer } from "../src/panels/lexer";
import { DEFAULT_LEXER_JSON } from "../src/samples";
import { MockHost } from "./mock-host";
import { mountPanel } from "./helpers";

describe("lexer rules and token panel", () => {
  it("按顺序展示类别、词素和起止位置", async () => {
    const host = new MockHost({
      result: { ok: true, tokens: helloTokens },
    });
    const { container, unmount } = await mountPanel(lexer, host);
    const rows = container.querySelectorAll("[data-testid=token-row]");
    expect(rows).toHaveLength(helloTokens.length);
    expect(rows[0]!.textContent).toContain("int");
    expect(rows[0]!.textContent).toContain("1:1");
    expect(rows[1]!.textContent).toContain("x");
    expect(rows[1]!.textContent).toContain("1:5");
    expect(rows[10]!.textContent).toContain("EOF");
    expect(rows[10]!.textContent).toContain("∅");
    expect(rows[10]!.textContent).toContain("1:21");
    await unmount();
  });

  it("点击普通 Token 和 EOF 都调用 focus", async () => {
    const host = new MockHost({
      result: { ok: true, tokens: helloTokens },
    });
    const { container, unmount } = await mountPanel(lexer, host);
    const rows = container.querySelectorAll("[data-testid=token-row]");
    fireEvent.click(rows[1]!);
    expect(host.focusCalls.at(-1)).toEqual({
      file: "source",
      start: [1, 5],
    });
    fireEvent.click(rows[10]!);
    expect(host.focusCalls.at(-1)).toEqual({
      file: "source",
      start: [1, 21],
    });
    await unmount();
  });

  it("语法失败时仍展示 failure.tokens", async () => {
    const host = new MockHost({
      result: null,
      failure: { ok: false, diagnostics: [], tokens: helloTokens },
    });
    const { container, unmount } = await mountPanel(lexer, host);
    expect(container.querySelectorAll("[data-testid=token-row]")).toHaveLength(
      helloTokens.length,
    );
    await unmount();
  });

  it("编辑 lexer.json 通过 edit 写回，并可恢复默认", async () => {
    const host = new MockHost({
      result: { ok: true, tokens: helloTokens },
    });
    const { container, unmount } = await mountPanel(lexer, host);
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "[]" } });
    expect(host.editCalls.at(-1)).toEqual({
      file: "lexer.json",
      text: "[]",
    });
    fireEvent.click(screen.getByRole("button", { name: "恢复默认" }));
    expect(host.editCalls.at(-1)).toEqual({
      file: "lexer.json",
      text: DEFAULT_LEXER_JSON,
    });
    await unmount();
  });

  it("过期结果给出提示", async () => {
    const host = new MockHost({
      result: { ok: true, tokens: helloTokens },
      stale: true,
    });
    const { unmount } = await mountPanel(lexer, host);
    expect(screen.getByText("结果已过期")).toBeTruthy();
    await unmount();
  });

  it("无 Token 时显示空状态", async () => {
    const host = new MockHost();
    const { unmount } = await mountPanel(lexer, host);
    expect(screen.getByText("暂无 Token，请先生成并扫描")).toBeTruthy();
    await unmount();
  });
});

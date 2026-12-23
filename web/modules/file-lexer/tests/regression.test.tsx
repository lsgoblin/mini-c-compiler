import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { SourceError } from "../../../../src/shared/types.js";
import { lexer } from "../src/panels/lexer";
import { MockHost } from "./mock-host";
import { mountPanel } from "./helpers";
import { modifiedReadRules, scanWith } from "./scanner";

describe("lexer regression: priority, positions and rule edits", () => {
  it("L1：if/ifx、=/==、<= 最长匹配", () => {
    expect(scanWith("if ifx = == <=").map((token) => token.kind)).toEqual([
      "if",
      "IDENT",
      "=",
      "==",
      "<=",
      "EOF",
    ]);
  });

  it("L2：CRLF 与 Tab 后非法字符定位到第 2 行第 2 列", () => {
    let error: unknown;
    try {
      scanWith("int x;\r\n\t@");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).start).toEqual([2, 2]);
  });

  it("G2：read 改 input 后 input 成为关键字，read 变成 IDENT", () => {
    const rules = modifiedReadRules();
    expect(scanWith("input(x);", rules).map((token) => token.kind)).toEqual([
      "input",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);
    expect(scanWith("read(x);", rules).map((token) => token.kind)).toEqual([
      "IDENT",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);
    // 恢复标准规则后，read 重新成为关键字，input 退回标识符。
    expect(scanWith("read(x);").map((token) => token.kind)).toEqual([
      "read",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);
    expect(scanWith("input(x);").map((token) => token.kind)).toEqual([
      "IDENT",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);
  });

  it("面板展示 Token，并在点击时通过 focus 定位", async () => {
    const tokens = scanWith("if ifx = == <=");
    const host = new MockHost({ result: { ok: true, tokens } });
    const { container, unmount } = await mountPanel(lexer, host);
    const rows = container.querySelectorAll("[data-testid=token-row]");
    expect(rows).toHaveLength(tokens.length);
    fireEvent.click(rows[4]!);
    expect(host.focusCalls.at(-1)).toEqual({
      file: "source",
      start: [1, 13],
    });
    await unmount();
  });
});

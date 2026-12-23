import { describe, expect, it } from "vitest";
import { SourceError } from "../../../../src/shared/types.js";
import { tokens as helloTokens } from "../../../../tests/fixtures/hello.ts";
import { EMPTY_SOURCE, HELLO_SOURCE } from "../src/samples";
import { scanWith } from "./scanner";

describe("file-lexer samples and source positions", () => {
  it("hello.mc 的 Token 与第一阶段 hello.ts 完全一致", () => {
    expect(scanWith(HELLO_SOURCE)).toEqual(helloTokens);
  });

  it("两个 x 在第 5、18 列，EOF 在第 21 列", () => {
    const tokens = scanWith(HELLO_SOURCE);
    expect(
      tokens
        .filter((token) => token.kind === "IDENT")
        .map((token) => token.start),
    ).toEqual([
      [1, 5],
      [1, 18],
    ]);
    expect(tokens.at(-1)).toEqual({
      kind: "EOF",
      lexeme: "",
      start: [1, 21],
      end: [1, 21],
    });
  });

  it("空文件只产生一个 EOF", () => {
    expect(scanWith(EMPTY_SOURCE)).toEqual([
      { kind: "EOF", lexeme: "", start: [1, 1], end: [1, 1] },
    ]);
  });

  it("CRLF 与 Tab 后的非法字符定位到第 2 行第 2 列", () => {
    let error: unknown;
    try {
      scanWith("int x;\r\n\t@");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).start).toEqual([2, 2]);
  });

  it("非法 @ 定位到第 1 行第 9 列", () => {
    let error: unknown;
    try {
      scanWith("int x = @;");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).start).toEqual([1, 9]);
  });
});

import { describe, expect, it } from "vitest";
import { StandaloneHost } from "../src/standalone-host";
import { modifiedReadRules } from "./scanner";

describe("standalone Host", () => {
  it("初始状态包含 hello 的 Token 与 generation", () => {
    const host = new StandaloneHost();
    const state = host.get();
    expect(state.generation?.generationId).toBe("local-1");
    expect(state.result?.tokens.at(-1)?.kind).toBe("EOF");
    expect(state.failure).toBeNull();
  });

  it("源码编辑标 stale，扫描失败保留诊断位置", async () => {
    const host = new StandaloneHost();
    host.edit("source", "int x = @;");
    expect(host.get().stale).toBe(true);
    await host.run("scan");
    expect(host.get().result).toBeNull();
    expect(host.get().failure?.diagnostics[0]?.start).toEqual([1, 9]);
  });

  it("lexer.json 编辑后 generation 置空，生成后可恢复扫描", async () => {
    const host = new StandaloneHost();
    host.edit("lexer.json", modifiedReadRules());
    expect(host.get().generation).toBeNull();

    await host.run("scan");
    expect(host.get().failure?.diagnostics[0]?.message).toContain("请先生成");

    await host.run("generate");
    expect(host.get().generation).not.toBeNull();

    host.edit("source", "input(x);");
    await host.run("scan");
    expect(host.get().result?.tokens.map((token) => token.kind)).toEqual([
      "input",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);
  });

  it("focus 与 subscribe 正常工作", () => {
    const host = new StandaloneHost();
    const seen: string[] = [];
    const unsubscribe = host.subscribe((state) =>
      seen.push(state.files.source),
    );
    let focused: unknown;
    const offFocus = host.onFocus((file, start) => {
      focused = { file, start };
    });

    host.focus("source", [1, 5]);
    host.edit("source", "x");

    unsubscribe();
    offFocus();

    expect(focused).toEqual({ file: "source", start: [1, 5] });
    expect(seen).toHaveLength(1);
  });
});

import { describe, expect, it, vi } from "vitest";
import { defaultFiles, helloSource } from "../src/defaults.ts";
import { LocalService } from "../src/local-service.ts";

function input(files = defaultFiles) {
  return {
    lexer: files["lexer.json"],
    grammar: files["grammar.json"],
  };
}

describe("LocalService", () => {
  it("generates first-stage tables and produces deterministic tokens and AST", async () => {
    const service = new LocalService({ newId: () => "generation-test" });
    const generated = await service.generate(input());
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    expect(generated.generationId).toBe("generation-test");
    expect(generated.conflicts.length).toBeGreaterThan(0);

    const run = { generationId: generated.generationId, source: helloSource };
    const scanned = await service.scan(run);
    expect(scanned.ok).toBe(true);
    if (!scanned.ok) return;
    expect(scanned.tokens.map((token) => token.kind)).toEqual([
      "int",
      "IDENT",
      "=",
      "NUMBER",
      ";",
      "write",
      "(",
      "IDENT",
      ")",
      ";",
      "EOF",
    ]);

    const compiled = await service.compile(run);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    expect(compiled.ast).toMatchObject({
      kind: "Program",
      statements: [
        { kind: "VarDecl", name: "x" },
        { kind: "Write" },
      ],
    });
    expect(compiled.tac).toBe("decl x\nx = 1\nwrite x\n");
    expect(compiled.astSvg).toMatch(/<svg\b/);
    expect(compiled.cfgSvg).toMatch(/<svg\b/);
    expect(compiled.warnings).toEqual([]);
  });

  it("supports the empty program and comparison operators", async () => {
    const service = new LocalService({
      newId: () => "symbols",
      render: async (dot) => `<svg data-dot="${dot.length}"></svg>`,
    });
    const generated = await service.generate(input());
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;

    const empty = await service.compile({
      generationId: generated.generationId,
      source: "",
    });
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect("ast" in empty && empty.ast.statements).toEqual([]);
    }

    const compared = await service.compile({
      generationId: generated.generationId,
      source:
        "int a = 1; write(a < 2); write(a > 2); write(a <= 2); write(a >= 2); write(a == 2); write(a != 2);",
    });
    expect(compared.ok).toBe(true);
    if (!compared.ok || !("ast" in compared)) return;
    const ops = compared.ast.statements.slice(1).map((statement) => {
      if (statement.kind !== "Write" || statement.value.kind !== "Binary") {
        throw new Error("expected binary write");
      }
      return statement.value.op;
    });
    expect(ops).toEqual(["<", ">", "<=", ">=", "==", "!="]);
  });

  it("returns complete failure tokens for a syntax error", async () => {
    const service = new LocalService({ newId: () => "syntax" });
    const generated = await service.generate(input());
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;

    const result = await service.compile({
      generationId: generated.generationId,
      source: "int x = ;\n",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject({
      stage: "parse",
      file: "source",
      start: [1, 9],
    });
    expect(result.tokens?.map((token) => token.kind)).toEqual([
      "int",
      "IDENT",
      "=",
      ";",
      "EOF",
    ]);
  });

  it("reports lexical, JSON, lexer-definition and grammar-definition failures", async () => {
    const service = new LocalService({ newId: () => "failures" });
    const generated = await service.generate(input());
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;

    const lexical = await service.compile({
      generationId: generated.generationId,
      source: "int x = @;",
    });
    expect(lexical).toMatchObject({
      ok: false,
      diagnostics: [{ stage: "scan", file: "source", start: [1, 9] }],
    });
    expect(lexical.ok ? [] : lexical.tokens).toBeUndefined();

    const badLexerJson = await service.generate({
      lexer: "[",
      grammar: defaultFiles["grammar.json"],
    });
    expect(badLexerJson).toMatchObject({
      ok: false,
      diagnostics: [{ file: "lexer.json", stage: "lexer" }],
    });

    const badGrammarJson = await service.generate({
      lexer: defaultFiles["lexer.json"],
      grammar: "{",
    });
    expect(badGrammarJson).toMatchObject({
      ok: false,
      diagnostics: [{ file: "grammar.json", stage: "grammar" }],
    });

    const badPattern = await service.generate({
      lexer: JSON.stringify([{ kind: "a", pattern: "a*" }]),
      grammar: defaultFiles["grammar.json"],
    });
    expect(badPattern.ok).toBe(false);
    if (!badPattern.ok) {
      expect(badPattern.diagnostics[0]).toMatchObject({
        file: "lexer.json",
        stage: "lexer",
      });
      expect(badPattern.diagnostics[0]?.message).toMatch(/lexer\[0\]/);
    }

    const grammar = JSON.parse(defaultFiles["grammar.json"]);
    grammar.productions[11].rhs.push("oops");
    const badGrammar = await service.generate({
      lexer: defaultFiles["lexer.json"],
      grammar: JSON.stringify(grammar),
    });
    expect(badGrammar.ok).toBe(false);
    if (!badGrammar.ok) {
      expect(badGrammar.diagnostics[0]).toMatchObject({
        file: "grammar.json",
        productionId: 12,
      });
    }

    const missing = await service.scan({
      generationId: "does-not-exist",
      source: helloSource,
    });
    expect(missing.ok).toBe(false);
  });

  it("keeps text and AST when the SVG renderer fails", async () => {
    const render = vi.fn(async () => {
      throw new Error("renderer offline");
    });
    const service = new LocalService({
      newId: () => "render-failure",
      render,
    });
    const generated = await service.generate(input());
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    const result = await service.compile({
      generationId: generated.generationId,
      source: helloSource,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || !("ast" in result)) return;
    expect(result.ast.kind).toBe("Program");
    expect(result.tac).toContain("write x");
    expect(result.astSvg).toBeNull();
    expect(result.cfgSvg).toBeNull();
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.map((warning) => warning.file)).toEqual([
      "ast.svg",
      "cfg.svg",
    ]);
    expect(render).toHaveBeenCalledTimes(2);
  });
});

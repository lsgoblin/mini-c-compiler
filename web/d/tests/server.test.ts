import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
  Compiled,
  Failure,
  Generated,
  Scanned,
} from "../../../docs/projects/contract.ts";
import {
  generateStandard,
  postJson,
  rootFiles,
  startServer,
} from "./support.ts";

type Server = Awaited<ReturnType<typeof startServer>>;

const closers: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function boot(
  options: Parameters<typeof startServer>[0] = {},
): Promise<Server> {
  const server = await startServer(options);
  closers.push(server.close);
  return server;
}

async function generate(server: Server, lexer: string, grammar: string) {
  const response = await postJson(server.baseUrl, "/api/generate", {
    lexer,
    grammar,
  });
  expect(response.status).toBe(200);
  return response.body as Generated | Failure;
}

async function compile(server: Server, generationId: string, source: string) {
  const response = await postJson(server.baseUrl, "/api/compile", {
    generationId,
    source,
  });
  expect(response.status).toBe(200);
  return response.body as Compiled | Failure;
}

describe("generate", () => {
  it("returns a generation id and the resolved else conflict", async () => {
    const server = await boot();
    const generated = await generate(
      server,
      rootFiles.lexer,
      rootFiles.grammar,
    );
    if (!generated.ok) throw new Error("expected generate to succeed");

    expect(generated.generationId).toMatch(/\S+/);
    expect(generated.conflicts).toHaveLength(1);
    expect(generated.conflicts[0]).toMatchObject({
      lookahead: "else",
      chosen: { kind: "shift" },
      reason: "nearest if",
    });
  });

  it("reports lexer and grammar failures with their file and production", async () => {
    const server = await boot();

    const badLexer = await generate(server, "[", rootFiles.grammar);
    if (badLexer.ok) throw new Error("expected failure");
    expect(badLexer.diagnostics[0]).toMatchObject({
      stage: "lexer",
      file: "lexer.json",
    });

    const rules = JSON.parse(rootFiles.lexer) as {
      kind: string;
      pattern: string;
    }[];
    rules.push({ kind: "empty", pattern: "a*" });
    const emptyRule = await generate(
      server,
      JSON.stringify(rules),
      rootFiles.grammar,
    );
    if (emptyRule.ok) throw new Error("expected failure");
    expect(emptyRule.diagnostics[0].message).toContain("matches empty string");

    const grammar = JSON.parse(rootFiles.grammar) as {
      productions: { id: number; rhs: string[] }[];
    };
    grammar.productions.find((item) => item.id === 13)!.rhs = ["oops"];
    const unknown = await generate(
      server,
      rootFiles.lexer,
      JSON.stringify(grammar),
    );
    if (unknown.ok) throw new Error("expected failure");
    expect(unknown.diagnostics[0]).toMatchObject({
      stage: "grammar",
      file: "grammar.json",
      productionId: 13,
    });
    expect(unknown.diagnostics[0].message).toContain("oops");
  });

  it("keeps the previous generation after a failed generate and recovers", async () => {
    const server = await boot();
    const first = await generateStandard(server.baseUrl);
    const broken = await generate(server, rootFiles.lexer, "{");
    expect(broken.ok).toBe(false);

    const stillUsable = await postJson(server.baseUrl, "/api/scan", {
      generationId: first,
      source: rootFiles.hello,
    });
    expect(stillUsable.status).toBe(200);
    expect((stillUsable.body as Scanned).ok).toBe(true);

    const second = await generateStandard(server.baseUrl);
    expect(second).not.toBe(first);
    const fresh = await compile(server, second, rootFiles.hello);
    expect(fresh.ok).toBe(true);
  });

  it("keeps concurrent generations independent", async () => {
    const server = await boot();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        postJson(server.baseUrl, "/api/generate", {
          lexer: rootFiles.lexer,
          grammar: rootFiles.grammar,
        }),
      ),
    );
    const bodies = responses.map((item) => item.body as Generated);
    expect(bodies.every((item) => item.ok)).toBe(true);
    const ids = new Set(bodies.map((item) => item.generationId));
    expect(ids.size).toBe(5);

    const compiled = await Promise.all(
      [...ids].map((id) => compile(server, id, rootFiles.hello)),
    );
    expect(compiled.every((item) => item.ok)).toBe(true);
  });
});

describe("scan and compile", () => {
  it("scans the hello sample with a unique EOF", async () => {
    const server = await boot();
    const id = await generateStandard(server.baseUrl);
    const response = await postJson(server.baseUrl, "/api/scan", {
      generationId: id,
      source: rootFiles.hello,
    });
    expect(response.status).toBe(200);
    const scanned = response.body as Scanned | Failure;
    if (!scanned.ok) throw new Error("expected scan to succeed");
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
    expect(scanned.tokens.filter((token) => token.kind === "EOF")).toHaveLength(
      1,
    );
  });

  it("compiles hello and sum with the first-stage outputs", async () => {
    const server = await boot();
    const id = await generateStandard(server.baseUrl);

    const hello = await compile(server, id, rootFiles.hello);
    if (!hello.ok) throw new Error("expected hello to compile");
    expect(hello.tac).toBe("decl x\nx = 1\nwrite x\n");
    expect(hello.warnings).toEqual([]);
    expect(hello.astSvg).toContain("<svg");
    expect(hello.cfgSvg).toContain("<svg");

    const sum = await compile(server, id, rootFiles.sum);
    if (!sum.ok) throw new Error("expected sum to compile");
    expect(sum.tac).toBe(rootFiles.sumTac);
    expect(sum.cfgSvg).toContain("<svg");
  });

  it("exposes sum loop back edges, if branches and the empty program", async () => {
    const dots: string[] = [];
    const server = await boot({
      render: async (dot) => {
        dots.push(dot);
        return "<svg></svg>";
      },
    });
    const id = await generateStandard(server.baseUrl);

    const sum = await compile(server, id, rootFiles.sum);
    if (!sum.ok) throw new Error("expected sum to compile");
    expect(dots[1]).toContain('B4 -> B1 [label="jump"]');
    expect(dots[1]).toContain('B1 -> B2 [label="true"]');
    expect(dots[1]).toContain('B1 -> B5 [label="false"]');

    dots.length = 0;
    const branch = await compile(server, id, "if (0) write(1); else write(2);");
    if (!branch.ok) throw new Error("expected branch to compile");
    expect(branch.tac).toBe(
      "ifFalse 0 goto L1\nwrite 1\ngoto L2\nL1:\nwrite 2\nL2:\n",
    );
    expect(dots[1]).toContain('B0 -> B1 [label="true"]');
    expect(dots[1]).toContain('B0 -> B2 [label="false"]');
    expect(dots[1]).toContain('B1 -> B3 [label="jump"]');
    expect(dots[1]).toContain('B2 -> B3 [label="next"]');

    dots.length = 0;
    const empty = await compile(server, id, "");
    if (!empty.ok) throw new Error("expected empty program to compile");
    expect(empty.ast.statements).toEqual([]);
    expect(empty.tac).toBe("");
    expect(dots[1]).toContain('ENTRY -> EXIT [label="next"]');
    expect(empty.astSvg).not.toBeNull();
    expect(empty.cfgSvg).not.toBeNull();
  });

  it("keeps tokens and removes artifacts after a syntax failure", async () => {
    const server = await boot();
    const id = await generateStandard(server.baseUrl);

    const failed = await compile(server, id, "int x");
    if (failed.ok) throw new Error("expected syntax failure");
    expect(failed.diagnostics[0]).toMatchObject({
      stage: "parse",
      file: "source",
      start: [1, 6],
    });
    expect(failed.tokens?.at(-1)?.kind).toBe("EOF");
    expect("tac" in failed).toBe(false);

    const recovered = await compile(server, id, rootFiles.hello);
    expect(recovered.ok).toBe(true);
  });

  it("supports a grammar without production 13 and fails at the equal sign", async () => {
    const server = await boot();
    const grammar = JSON.parse(rootFiles.grammar) as {
      productions: { id: number }[];
    };
    grammar.productions = grammar.productions.filter((item) => item.id !== 13);
    const generated = await generate(
      server,
      rootFiles.lexer,
      JSON.stringify(grammar),
    );
    if (!generated.ok) throw new Error("expected generate to succeed");

    const init = await compile(server, generated.generationId, "int x = 1;");
    if (init.ok) throw new Error("expected init to fail");
    expect(init.diagnostics[0].start).toEqual([1, 7]);
    expect(init.tokens?.at(-1)?.kind).toBe("EOF");

    const declaration = await compile(server, generated.generationId, "int x;");
    expect(declaration.ok).toBe(true);
  });

  it("rejects unknown generation ids", async () => {
    const server = await boot();
    for (const path of ["/api/scan", "/api/compile"]) {
      const response = await postJson(server.baseUrl, path, {
        generationId: "missing",
        source: "",
      });
      expect(response.status).toBe(200);
      const failure = response.body as Failure;
      expect(failure.ok).toBe(false);
      expect(failure.diagnostics[0].stage).toBe("generation");
    }
  });

  it("reports a lexical failure without a token stream", async () => {
    const server = await boot();
    const id = await generateStandard(server.baseUrl);
    const failed = await compile(server, id, "int x = @;");
    if (failed.ok) throw new Error("expected lexical failure");
    expect(failed.diagnostics[0]).toMatchObject({
      stage: "scan",
      file: "source",
      start: [1, 9],
    });
    expect(failed.tokens).toBeUndefined();

    const scanResponse = await postJson(server.baseUrl, "/api/scan", {
      generationId: id,
      source: "int x = @;",
    });
    expect(scanResponse.status).toBe(200);
    const scanFailure = scanResponse.body as Failure;
    expect(scanFailure.ok).toBe(false);
    expect(scanFailure.diagnostics[0].start).toEqual([1, 9]);
  });
});

describe("request guards", () => {
  it("rejects malformed JSON, missing fields and extra path fields", async () => {
    const server = await boot();

    const malformed = await postJson(server.baseUrl, "/api/generate", "{");
    expect(malformed.status).toBe(400);
    expect((malformed.body as Failure).diagnostics[0].stage).toBe("request");

    const missing = await postJson(server.baseUrl, "/api/generate", {
      lexer: rootFiles.lexer,
    });
    expect(missing.status).toBe(400);

    const pathField = await postJson(server.baseUrl, "/api/generate", {
      lexer: rootFiles.lexer,
      grammar: rootFiles.grammar,
      outDir: "/tmp/elsewhere",
    });
    expect(pathField.status).toBe(400);
    expect((pathField.body as Failure).diagnostics[0].message).toContain(
      "outDir",
    );

    const wrongType = await postJson(server.baseUrl, "/api/scan", {
      generationId: 42,
      source: "",
    });
    expect(wrongType.status).toBe(400);
  });

  it("rejects unknown routes, wrong methods and oversized bodies", async () => {
    const server = await boot({ maxBodyBytes: 512 });

    const unknown = await postJson(server.baseUrl, "/api/nope", {});
    expect(unknown.status).toBe(404);

    const method = await fetch(server.baseUrl + "/api/compile");
    expect(method.status).toBe(405);

    const oversized = await postJson(server.baseUrl, "/api/generate", {
      lexer: rootFiles.lexer,
      grammar: rootFiles.grammar,
    });
    expect(oversized.status).toBe(413);
    expect((oversized.body as Failure).diagnostics[0].stage).toBe("request");

    const health = await fetch(server.baseUrl + "/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
  });
});

describe("isolated workspaces", () => {
  it("writes artifacts inside one request directory and removes it afterwards", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "mini-c-d-test-"));
    closers.push(async () => rmSync(tempRoot, { recursive: true, force: true }));
    const seen: string[][] = [];
    const server = await boot({
      tempRoot,
      render: async (dot) => {
        seen.push(readdirSync(tempRoot));
        return "<svg></svg>";
      },
    });
    const id = await generateStandard(server.baseUrl);

    const compiled = await compile(server, id, rootFiles.hello);
    expect(compiled.ok).toBe(true);
    expect(seen[0]).toHaveLength(1);
    expect(seen[0][0]).toMatch(/^mini-c-d-/);
    expect(seen[1]).toEqual(seen[0]);
    expect(readdirSync(tempRoot)).toEqual([]);

    const failed = await compile(server, id, "int x");
    expect(failed.ok).toBe(false);
    expect(readdirSync(tempRoot)).toEqual([]);

    const brokenRender = await boot({
      tempRoot,
      render: async () => {
        throw new Error("renderer unavailable");
      },
    });
    const brokenId = await generateStandard(brokenRender.baseUrl);
    const broken = await compile(brokenRender, brokenId, rootFiles.hello);
    if (!broken.ok) throw new Error("expected compile to succeed");
    expect(broken.astSvg).toBeNull();
    expect(broken.cfgSvg).toBeNull();
    expect(broken.warnings).toHaveLength(2);
    expect(readdirSync(tempRoot)).toEqual([]);
  });

  it("gives concurrent compiles separate directories", async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "mini-c-d-test-"));
    closers.push(async () => rmSync(tempRoot, { recursive: true, force: true }));

    let arrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const observed: string[][] = [];
    const server = await boot({
      tempRoot,
      render: async () => {
        observed.push(readdirSync(tempRoot));
        arrived++;
        if (arrived >= 3) release();
        await gate;
        return "<svg></svg>";
      },
    });
    const id = await generateStandard(server.baseUrl);
    const results = await Promise.all(
      Array.from({ length: 3 }, () => compile(server, id, rootFiles.hello)),
    );
    expect(results.every((item) => item.ok)).toBe(true);
    expect(observed[0]).toHaveLength(3);
    expect(new Set(observed[0]).size).toBe(3);
    expect(readdirSync(tempRoot)).toEqual([]);
  });
});

describe("rendering failures", () => {
  it("keeps text artifacts and reports warnings for missing SVG", async () => {
    const server = await boot({
      render: async () => {
        throw new Error("viz failed");
      },
    });
    const id = await generateStandard(server.baseUrl);
    const compiled = await compile(server, id, rootFiles.hello);
    if (!compiled.ok) throw new Error("expected compile to succeed");
    expect(compiled.astSvg).toBeNull();
    expect(compiled.cfgSvg).toBeNull();
    expect(compiled.warnings.map((item) => item.file)).toEqual([
      "ast.svg",
      "cfg.svg",
    ]);
    expect(compiled.warnings[0].message).toContain("viz failed");
    expect(compiled.tac).toBe("decl x\nx = 1\nwrite x\n");
  });

  it("keeps the CFG when only the AST renderer fails", async () => {
    let call = 0;
    const server = await boot({
      render: async () => {
        call++;
        if (call === 1) throw new Error("ast failed");
        return "<svg></svg>";
      },
    });
    const id = await generateStandard(server.baseUrl);
    const compiled = await compile(server, id, rootFiles.hello);
    if (!compiled.ok) throw new Error("expected compile to succeed");
    expect(compiled.astSvg).toBeNull();
    expect(compiled.cfgSvg).toBe("<svg></svg>");
    expect(compiled.warnings.map((item) => item.file)).toEqual(["ast.svg"]);
  });
});

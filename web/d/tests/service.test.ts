import { afterEach, describe, expect, it } from "vitest";
import type {
  Compiled,
  Failure,
  Generated,
  Scanned,
} from "../../../docs/projects/contract.ts";
import { createService } from "../src/service.ts";
import { postJson, rootFiles, startServer } from "./support.ts";

const closers: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function boot() {
  const server = await startServer();
  closers.push(server.close);
  return server;
}

describe("createService", () => {
  it("talks to the local API for generate, scan and compile", async () => {
    const server = await boot();
    const service = createService(server.baseUrl + "/");

    const generated = (await service.generate({
      lexer: rootFiles.lexer,
      grammar: rootFiles.grammar,
    })) as Generated;
    expect(generated.ok).toBe(true);

    const scanned = (await service.scan({
      generationId: generated.generationId,
      source: rootFiles.hello,
    })) as Scanned;
    expect(scanned.ok).toBe(true);
    expect(scanned.tokens).toHaveLength(11);

    const compiled = (await service.compile({
      generationId: generated.generationId,
      source: rootFiles.sum,
    })) as Compiled;
    expect(compiled.ok).toBe(true);
    expect(compiled.tac).toBe(rootFiles.sumTac);
    expect(compiled.ast.kind).toBe("Program");
  });

  it("returns Failure responses without throwing", async () => {
    const server = await boot();
    const service = createService(server.baseUrl);
    const failed = (await service.generate({
      lexer: "[",
      grammar: rootFiles.grammar,
    })) as Failure;
    expect(failed.ok).toBe(false);
    expect(failed.diagnostics[0].file).toBe("lexer.json");

    const generated = (await service.generate({
      lexer: rootFiles.lexer,
      grammar: rootFiles.grammar,
    })) as Generated;
    const missing = (await service.compile({
      generationId: "missing",
      source: "",
    })) as Failure;
    expect(missing.ok).toBe(false);
    expect(missing.diagnostics[0].stage).toBe("generation");
    expect(generated.ok).toBe(true);

    const scanFailed = (await service.scan({
      generationId: generated.generationId,
      source: "@",
    })) as Failure;
    expect(scanFailed.ok).toBe(false);
    expect(scanFailed.diagnostics[0].file).toBe("source");
  });

  it("surfaces request errors from the API as failures", async () => {
    const server = await boot();
    const response = await postJson(server.baseUrl, "/api/generate", {
      lexer: rootFiles.lexer,
      grammar: rootFiles.grammar,
      outDir: "/tmp/anywhere",
    });
    expect(response.status).toBe(400);
    expect((response.body as Failure).ok).toBe(false);
  });

  it("rejects on network errors", async () => {
    const service = createService("http://127.0.0.1:1");
    await expect(
      service.generate({ lexer: rootFiles.lexer, grammar: rootFiles.grammar }),
    ).rejects.toThrow();
  });
});

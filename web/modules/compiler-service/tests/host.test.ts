import { describe, expect, it } from "vitest";
import type {
  Compiled,
  Failure,
  Generated,
  Host,
  Scanned,
  Service,
  State,
} from "../../../shared/contract.ts";
import { createHost } from "../src/host.ts";
import { rootFiles } from "./support.ts";

const files = {
  source: rootFiles.hello,
  "lexer.json": rootFiles.lexer,
  "grammar.json": rootFiles.grammar,
};

const generated: Generated = {
  ok: true,
  generationId: "g-1",
  conflicts: [],
};

const tokens = [{ kind: "EOF", lexeme: "", start: [1, 1], end: [1, 1] }] as Scanned["tokens"];

const scanned: Scanned = { ok: true, tokens };

const compiled: Compiled = {
  ok: true,
  tokens,
  ast: { kind: "Program", statements: [], start: [1, 1], end: [1, 1] },
  tac: "",
  astSvg: "<svg/>",
  cfgSvg: "<svg/>",
  warnings: [],
};

function stateOf(host: Host) {
  return host.get() as State;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("compiler-service host", () => {
  it("runs generate, scan and compile and keeps the last generation", async () => {
    const service: Service = {
      generate: async () => generated,
      scan: async () => scanned,
      compile: async () => ({ ok: false, diagnostics: [] }) as Failure,
    };
    const host = createHost(service, files);
    expect(stateOf(host).generation).toBeNull();

    await host.run("scan");
    expect(stateOf(host).failure).toBeNull();

    await host.run("generate");
    expect(stateOf(host).generation?.generationId).toBe("g-1");
    expect(stateOf(host).busy).toBe(false);

    await host.run("scan");
    expect(stateOf(host).result).toEqual(scanned);

    await host.run("compile");
    expect(stateOf(host).result).toBeNull();
    expect(stateOf(host).failure).not.toBeNull();
    expect(stateOf(host).generation?.generationId).toBe("g-1");
  });

  it("clears the generation when rules change and marks old results stale", async () => {
    const service: Service = {
      generate: async () => generated,
      scan: async () => scanned,
      compile: async () => compiled,
    };
    const host = createHost(service, files);
    await host.run("generate");
    await host.run("compile");
    expect(stateOf(host).stale).toBe(false);

    host.edit("lexer.json", rootFiles.lexer + " ");
    const edited = stateOf(host);
    expect(edited.generation).toBeNull();
    expect(edited.stale).toBe(true);
    expect(edited.result).not.toBeNull();

    await host.run("scan");
    expect(stateOf(host).stale).toBe(true);
  });

  it("marks source edits stale but keeps the generation", async () => {
    const host = createHost(
      {
        generate: async () => generated,
        scan: async () => scanned,
        compile: async () => compiled,
      },
      files,
    );
    await host.run("generate");
    await host.run("scan");
    host.edit("source", "int y;");
    expect(stateOf(host).generation?.generationId).toBe("g-1");
    expect(stateOf(host).stale).toBe(true);
  });

  it("ignores responses that arrive after a newer edit", async () => {
    const pending = deferred<Generated>();
    const host = createHost(
      {
        generate: () => pending.promise,
        scan: async () => scanned,
        compile: async () => compiled,
      },
      files,
    );
    const running = host.run("generate");
    expect(stateOf(host).busy).toBe(true);

    host.edit("source", "int z;");
    pending.resolve(generated);
    await running;

    expect(stateOf(host).generation).toBeNull();
    expect(stateOf(host).busy).toBe(false);
  });

  it("turns rejected service calls into a failure", async () => {
    const host = createHost(
      {
        generate: async () => {
          throw new Error("offline");
        },
        scan: async () => scanned,
        compile: async () => compiled,
      },
      files,
    );
    await host.run("generate");
    expect(stateOf(host).failure?.diagnostics[0].message).toContain("offline");
    expect(stateOf(host).busy).toBe(false);
  });

  it("does not start a second request while busy", async () => {
    const pending = deferred<Generated>();
    let calls = 0;
    const host = createHost(
      {
        generate: () => {
          calls++;
          return pending.promise;
        },
        scan: async () => scanned,
        compile: async () => compiled,
      },
      files,
    );
    const first = host.run("generate");
    await host.run("generate");
    expect(calls).toBe(1);
    pending.resolve(generated);
    await first;
  });
});

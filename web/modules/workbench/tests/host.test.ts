import { describe, expect, it, vi } from "vitest";
import type {
  Compiled,
  Failure,
  Generated,
  Scanned,
  Service,
} from "../../../shared/contract.ts";
import { freshFiles, helloSource } from "../src/defaults.ts";
import { createHost } from "../src/host.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const generated = (id = "g1"): Generated => ({
  ok: true,
  generationId: id,
  conflicts: [],
});

const token = {
  kind: "EOF",
  lexeme: "",
  start: [1, 1] as const,
  end: [1, 1] as const,
};

const scanned = (kind = "IDENT"): Scanned => ({
  ok: true,
  tokens: [
    { ...token, kind, lexeme: "x", end: [1, 2] },
    token,
  ],
});

const compiled = (): Compiled => ({
  ok: true,
  tokens: [token],
  ast: {
    kind: "Program",
    statements: [],
    start: [1, 1],
    end: [1, 1],
  },
  tac: "",
  astSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>",
  cfgSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>",
  warnings: [],
});

function service(overrides: Partial<Service> = {}): Service {
  return {
    generate: vi.fn(async () => generated()),
    scan: vi.fn(async () => scanned()),
    compile: vi.fn(async () => compiled()),
    ...overrides,
  };
}

describe("workbench Host", () => {
  it("initializes defaults, edits immutable snapshots and publishes focus", async () => {
    const host = createHost(service(), freshFiles());
    const initial = host.get();
    expect(initial.files.source).toContain("while");
    expect(initial.generation).toBeNull();
    expect(initial.result).toBeNull();
    expect(initial.busy).toBe(false);

    const stateListener = vi.fn();
    const viewListener = vi.fn();
    const unsubscribeState = host.subscribe(stateListener);
    const unsubscribeView = host.subscribeView(viewListener);

    host.edit("source", helloSource);
    expect(host.get().files.source).toBe(helloSource);
    expect(initial.files.source).not.toBe(helloSource);
    expect(stateListener).toHaveBeenCalledTimes(1);

    host.edit("source", helloSource);
    expect(stateListener).toHaveBeenCalledTimes(1);

    host.focus("lexer.json", [4, 7]);
    expect(host.getView()).toMatchObject({
      file: "lexer.json",
      target: [4, 7],
    });
    expect(viewListener).toHaveBeenCalledTimes(1);
    host.focus("grammar.json", null);
    expect(host.getView().file).toBe("grammar.json");
    expect(host.getView().target).toBeNull();
    expect(viewListener).toHaveBeenCalledTimes(2);

    unsubscribeState();
    unsubscribeView();
    host.edit("source", "int z;");
    host.focus("source", [2, 1]);
    expect(stateListener).toHaveBeenCalledTimes(1);
    expect(viewListener).toHaveBeenCalledTimes(2);
  });

  it("blocks duplicate submission and moves through generation to success", async () => {
    const generation = deferred<Generated>();
    const scan = deferred<Scanned>();
    const generateSpy = vi.fn(() => generation.promise);
    const scanSpy = vi.fn(() => scan.promise);
    const host = createHost(
      service({ generate: generateSpy, scan: scanSpy }),
      freshFiles(),
    );

    await host.run("scan");
    expect(scanSpy).not.toHaveBeenCalled();

    const first = host.run("generate");
    expect(host.get().busy).toBe(true);
    await host.run("generate");
    expect(generateSpy).toHaveBeenCalledTimes(1);
    expect(host.get().busy).toBe(true);

    generation.resolve(generated());
    await first;
    expect(host.get()).toMatchObject({
      busy: false,
      stale: false,
      generation: { ok: true, generationId: "g1" },
      result: null,
    });

    const second = host.run("scan", );
    expect(host.get().busy).toBe(true);
    await host.run("compile");
    expect(scanSpy).toHaveBeenCalledTimes(1);
    scan.resolve(scanned());
    await second;
    expect(host.get()).toMatchObject({
      busy: false,
      failure: null,
      result: { ok: true, tokens: scanned().tokens },
    });
  });

  it("marks source edits stale and ignores an old in-flight response", async () => {
    const oldScan = deferred<Scanned>();
    const newScan = deferred<Scanned>();
    const scanSpy = vi
      .fn<Service["scan"]>()
      .mockImplementationOnce(() => oldScan.promise)
      .mockImplementationOnce(() => newScan.promise);
    const host = createHost(service({ scan: scanSpy }), freshFiles());
    await host.run("generate");

    const oldRequest = host.run("scan");
    host.edit("source", helloSource);
    expect(host.get()).toMatchObject({
      busy: false,
      stale: true,
      result: null,
    });

    const currentRequest = host.run("scan");
    newScan.resolve(scanned("NUMBER"));
    await currentRequest;
    expect(host.get().result?.tokens[0]?.kind).toBe("NUMBER");
    expect(host.get().stale).toBe(false);

    oldScan.resolve(scanned("OLD"));
    await oldRequest;
    expect(host.get().result?.tokens[0]?.kind).toBe("NUMBER");
    expect(host.get().stale).toBe(false);
  });

  it("keeps only the latest response when two requests resolve out of order", async () => {
    const first = deferred<Compiled>();
    const second = deferred<Compiled>();
    const compileSpy = vi
      .fn<Service["compile"]>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const host = createHost(service({ compile: compileSpy }), freshFiles());
    await host.run("generate");

    const one = host.run("compile");
    host.edit("source", helloSource);
    const two = host.run("compile");

    const newest = compiled();
    newest.tac = "newest";
    second.resolve(newest);
    await two;
    expect(host.get().result).toMatchObject({ tac: "newest" });

    const oldest = compiled();
    oldest.tac = "oldest";
    first.resolve(oldest);
    await one;
    expect(host.get().result).toMatchObject({ tac: "newest" });
  });

  it("clears old artifacts on failure, retains failure tokens and preserves generation", async () => {
    const failure: Failure = {
      ok: false,
      diagnostics: [
        {
          stage: "parse",
          file: "source",
          start: [1, 9],
          message: "unexpected ;",
        },
      ],
      tokens: scanned().tokens,
    };
    const compileSpy = vi
      .fn<Service["compile"]>()
      .mockResolvedValueOnce(compiled())
      .mockResolvedValueOnce(failure)
      .mockRejectedValueOnce(new Error("offline"));
    const host = createHost(service({ compile: compileSpy }), freshFiles());
    await host.run("generate");
    await host.run("compile");
    expect(host.get().result).not.toBeNull();

    await host.run("compile");
    expect(host.get().result).toBeNull();
    expect(host.get().failure).toEqual(failure);
    expect(host.get().generation?.generationId).toBe("g1");

    await host.run("compile");
    expect(host.get().result).toBeNull();
    expect(host.get().failure?.diagnostics[0]?.message).toContain(
      "服务调用失败：offline",
    );
  });

  it("preserves the previous effective batch when regeneration fails", async () => {
    const generateSpy = vi
      .fn<Service["generate"]>()
      .mockResolvedValueOnce(generated("stable"))
      .mockResolvedValueOnce({
        ok: false,
        diagnostics: [
          {
            stage: "grammar",
            file: "grammar.json",
            start: null,
            message: "bad grammar",
          },
        ],
      } satisfies Failure);
    const host = createHost(service({ generate: generateSpy }), freshFiles());
    await host.run("generate");
    await host.run("compile");
    await host.run("generate");
    expect(host.get().generation?.generationId).toBe("stable");
    expect(host.get().result).toBeNull();
    expect(host.get().failure?.diagnostics[0]?.file).toBe("grammar.json");
  });

  it("invalidates generation and stale work after rule edits", async () => {
    const scanSpy = vi.fn<Service["scan"]>(async () => scanned());
    const host = createHost(service({ scan: scanSpy }), freshFiles());
    await host.run("generate");
    await host.run("scan");

    host.edit("lexer.json", host.get().files["lexer.json"] + "\n");
    expect(host.get().generation).toBeNull();
    expect(host.get().stale).toBe(true);
    expect(host.get().result).not.toBeNull();

    await host.run("scan");
    expect(scanSpy).toHaveBeenCalledTimes(1);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  Compiled,
  Generated,
  Run,
  Service,
} from "../../../shared/contract.ts";
import { PreviewService } from "../src/preview-service.ts";

const input: Run = { generationId: "g", source: "int x;" };

function compiled(name: string): Compiled {
  return {
    ok: true,
    tokens: [],
    ast: {
      kind: "Program",
      statements: [
        {
          kind: "VarDecl",
          name,
          value: null,
          start: [1, 1],
          end: [1, 6],
        },
      ],
      start: [1, 1],
      end: [1, 6],
    },
    tac: "",
    astSvg: null,
    cfgSvg: null,
    warnings: [],
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("PreviewService response modes", () => {
  it("returns a visible Failure in failure mode without calling the local service", async () => {
    const generate = vi.fn<Service["generate"]>();
    const local: Service = {
      generate,
      scan: vi.fn<Service["scan"]>(),
      compile: vi.fn<Service["compile"]>(),
    };
    const preview = new PreviewService(local);
    preview.setMode("failure");
    const result = await preview.generate({ lexer: "", grammar: "" });
    expect(result).toMatchObject({
      ok: false,
      diagnostics: [
        {
          stage: "generate",
          file: "grammar.json",
          message: "预览响应：generate 请求返回失败",
        },
      ],
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it("delays forwarded responses by 650ms", async () => {
    vi.useFakeTimers();
    const compile = vi.fn<Service["compile"]>(async () => compiled("x"));
    const preview = new PreviewService({
      generate: vi.fn<Service["generate"]>(),
      scan: vi.fn<Service["scan"]>(),
      compile,
    });
    preview.setMode("delay");
    const pending = preview.compile(input);
    await vi.advanceTimersByTimeAsync(649);
    expect(compile).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(compile).toHaveBeenCalledTimes(1);
  });

  it("resolves the second run first and the first run later", async () => {
    vi.useFakeTimers();
    const compile = vi
      .fn<Service["compile"]>()
      .mockResolvedValueOnce(compiled("first"))
      .mockResolvedValueOnce(compiled("second"));
    const preview = new PreviewService({
      generate: vi.fn<Service["generate"]>(async () => ({
        ok: true,
        generationId: "g",
        conflicts: [],
      } satisfies Generated)),
      scan: vi.fn<Service["scan"]>(),
      compile,
    });
    preview.setMode("out-of-order");
    const order: string[] = [];
    const first = preview.compile(input).then((result) => {
      order.push("first");
      return result;
    });
    const second = preview.compile(input).then((result) => {
      order.push("second");
      return result;
    });
    await vi.advanceTimersByTimeAsync(120);
    expect(order).toEqual(["second"]);
    await vi.advanceTimersByTimeAsync(1280);
    expect(order).toEqual(["second", "first"]);
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  });
});

import { useEffect, useRef } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  Compiled,
  Host,
  Scanned,
  State,
} from "../../../shared/contract.ts";
import { artifactList } from "../src/artifacts.ts";
import { ir } from "../src/ir.tsx";
import { rootFiles } from "./support.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const files = {
  source: rootFiles.hello,
  "lexer.json": rootFiles.lexer,
  "grammar.json": rootFiles.grammar,
};

const tokens: Scanned["tokens"] = [
  { kind: "EOF", lexeme: "", start: [1, 1], end: [1, 1] },
];

const compiled: Compiled = {
  ok: true,
  tokens,
  ast: {
    kind: "Program",
    statements: [],
    start: [1, 1],
    end: [1, 1],
  },
  tac: "decl x\nx = 1\nwrite x\n",
  astSvg: '<svg id="ast"></svg>',
  cfgSvg: '<svg id="cfg"></svg>',
  warnings: [],
};

function stateWith(overrides: Partial<State> = {}): State {
  return {
    files,
    generation: { ok: true, generationId: "g-1", conflicts: [] },
    result: compiled,
    failure: null,
    busy: false,
    stale: false,
    ...overrides,
  };
}

function makeHost(initial: State) {
  let state = initial;
  const listeners = new Set<(state: Readonly<State>) => void>();
  const host: Host = {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    edit() {},
    focus() {},
    run: async () => {},
  };
  return {
    host,
    set(next: State) {
      state = next;
      act(() => {
        for (const listener of [...listeners]) listener(state);
      });
    },
  };
}

function Harness({ host }: { host: Host }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const dispose = ir(ref.current, host);
    return () => {
      queueMicrotask(dispose);
    };
  }, [host]);
  return <div ref={ref} />;
}

function buttons(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLButtonElement>("[data-artifact]")];
}

describe("artifactList", () => {
  it("builds the five artifacts with the first-stage text formats", () => {
    const list = artifactList(stateWith());
    expect(list.map((item) => item.name)).toEqual([
      "tokens.json",
      "ast.json",
      "ast.svg",
      "tac.txt",
      "cfg.svg",
    ]);
    expect(list.every((item) => item.text !== null)).toBe(true);
    expect(list[0].text).toBe(JSON.stringify(tokens, null, 2) + "\n");
    expect(list[1].text).toBe(JSON.stringify(compiled.ast, null, 2) + "\n");
    expect(list[3].text).toBe(compiled.tac);
  });

  it("blocks every artifact once the result is stale", () => {
    const list = artifactList(stateWith({ stale: true }));
    expect(list.every((item) => item.text === null)).toBe(true);
    expect(list[0].reason).toContain("已过期");
  });

  it("leaves the text artifacts available when an SVG is missing", () => {
    const list = artifactList(
      stateWith({
        result: {
          ...compiled,
          astSvg: null,
          warnings: [
            {
              stage: "render",
              file: "ast.svg",
              start: null,
              message: "AST SVG 渲染失败：boom",
            },
          ],
        },
      }),
    );
    const byName = Object.fromEntries(list.map((item) => [item.name, item]));
    expect(byName["ast.svg"].text).toBeNull();
    expect(byName["ast.svg"].reason).toContain("boom");
    expect(byName["tac.txt"].text).toBe(compiled.tac);
    expect(byName["cfg.svg"].text).toBe(compiled.cfgSvg);
  });
});

describe("ir mount", () => {
  it("shows TAC, CFG and five enabled downloads", async () => {
    const { host } = makeHost(stateWith());
    const { container, unmount } = render(<Harness host={host} />);

    expect(screen.getByTestId("compiler-tac").textContent).toBe(compiled.tac);
    const image = screen.getByAltText("控制流图");
    expect(image.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);

    const downloadButtons = buttons(container);
    expect(downloadButtons.map((button) => button.dataset.artifact)).toEqual([
      "tokens.json",
      "ast.json",
      "ast.svg",
      "tac.txt",
      "cfg.svg",
    ]);
    expect(downloadButtons.every((button) => !button.disabled)).toBe(true);

    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.innerHTML).toBe("");
  });

  it("disables every download and shows a warning when stale", () => {
    const { host, set } = makeHost(stateWith());
    const { container } = render(<Harness host={host} />);
    set(stateWith({ stale: true }));

    expect(screen.getByText("结果已过期")).toBeTruthy();
    expect(screen.getByText(/源程序或规则已修改/)).toBeTruthy();
    expect(buttons(container).every((button) => button.disabled)).toBe(true);
    expect(screen.getByTestId("compiler-tac").textContent).toBe(compiled.tac);
  });

  it("keeps the TAC and reports a missing SVG", () => {
    const { host } = makeHost(
      stateWith({
        result: {
          ...compiled,
          cfgSvg: null,
          warnings: [
            {
              stage: "render",
              file: "cfg.svg",
              start: null,
              message: "CFG SVG 渲染失败：boom",
            },
          ],
        },
      }),
    );
    const { container } = render(<Harness host={host} />);
    const byName = Object.fromEntries(
      buttons(container).map((button) => [button.dataset.artifact, button]),
    );
    expect(byName["cfg.svg"].disabled).toBe(true);
    expect(byName["cfg.svg"].title).toContain("boom");
    expect(byName["tac.txt"].disabled).toBe(false);
    expect(screen.getAllByText("CFG SVG 渲染失败：boom").length).toBeGreaterThan(0);
    expect(screen.getByTestId("compiler-tac").textContent).toBe(compiled.tac);
  });

  it("shows a scan-only result without enabling compilation downloads", () => {
    const { host } = makeHost(
      stateWith({ result: { ok: true, tokens } }),
    );
    const { container } = render(<Harness host={host} />);
    const byName = Object.fromEntries(
      buttons(container).map((button) => [button.dataset.artifact, button]),
    );
    expect(byName["tokens.json"].disabled).toBe(false);
    expect(byName["tac.txt"].disabled).toBe(true);
    expect(screen.getByText(/已扫描 1 个 Token/)).toBeTruthy();
  });

  it("disables downloads when there is no result or a failure", () => {
    const { host, set } = makeHost(stateWith({ result: null }));
    const { container } = render(<Harness host={host} />);
    expect(buttons(container).every((button) => button.disabled)).toBe(true);

    set(
      stateWith({
        result: null,
        failure: {
          ok: false,
          diagnostics: [
            { stage: "parse", file: "source", start: [1, 6], message: "missing" },
          ],
        },
      }),
    );
    expect(buttons(container).every((button) => button.disabled)).toBe(true);
    expect(screen.getAllByText(/最近一次请求失败/).length).toBeGreaterThan(0);
  });

  it("downloads the selected artifact text", () => {
    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:artifact");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let downloaded: { name: string; href: string } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        downloaded = { name: this.download, href: this.href };
      },
    );

    const { host } = makeHost(stateWith());
    const { container } = render(<Harness host={host} />);
    const tac = container.querySelector<HTMLButtonElement>(
      '[data-artifact="tac.txt"]',
    )!;
    act(() => {
      tac.click();
    });

    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = createUrl.mock.calls[0][0] as Blob;
    expect(blob.size).toBe(new TextEncoder().encode(compiled.tac).length);
    expect(blob.type).toContain("text/plain");
    expect(downloaded).toEqual({ name: "tac.txt", href: "blob:artifact" });
  });
});

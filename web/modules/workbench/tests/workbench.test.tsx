import { act, fireEvent, waitFor, within } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import type {
  Compiled,
  Failure,
  FileKey,
  Files,
  Generated,
  Host,
  Mount,
  Pos,
  Scanned,
  Service,
  Slots,
} from "../../../shared/contract.ts";
import { start } from "../src/index.ts";

type FakeEditor = {
  file: FileKey;
  setFile: ReturnType<typeof vi.fn>;
  syncFiles: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  emit: (text: string) => void;
};

const editorControl = vi.hoisted(() => ({
  instances: [] as FakeEditor[],
  failNext: null as Error | null,
}));

vi.mock("../src/monaco-runtime.ts", () => ({
  createLocalEditor(
    _container: HTMLElement,
    initialFiles: Files,
    initialFile: FileKey,
    onEdit: (file: FileKey, text: string) => void,
  ) {
    if (editorControl.failNext) {
      const error = editorControl.failNext;
      editorControl.failNext = null;
      throw error;
    }
    let file = initialFile;
    const files = { ...initialFiles };
    const instance: FakeEditor = {
      get file() {
        return file;
      },
      set file(next: FileKey) {
        file = next;
      },
      setFile: vi.fn((next: FileKey) => {
        file = next;
      }),
      syncFiles: vi.fn((next: Files) => {
        Object.assign(files, next);
      }),
      focus: vi.fn(),
      dispose: vi.fn(),
      emit(text: string) {
        files[file] = text;
        onEdit(file, text);
      },
    };
    editorControl.instances.push(instance);
    return instance;
  },
}));

const eofToken = {
  kind: "EOF",
  lexeme: "",
  start: [1, 1] as const,
  end: [1, 1] as const,
};

const generated: Generated = {
  ok: true,
  generationId: "generation-ui",
  conflicts: [],
};

const scanned: Scanned = {
  ok: true,
  tokens: [
    {
      kind: "IDENT",
      lexeme: "x",
      start: [1, 1],
      end: [1, 2],
    },
    eofToken,
  ],
};

function compiled(overrides: Partial<Compiled> = {}): Compiled {
  return {
    ok: true,
    tokens: scanned.tokens,
    ast: {
      kind: "Program",
      statements: [],
      start: [1, 1],
      end: [1, 1],
    },
    tac: "",
    astSvg:
      '<svg xmlns="http://www.w3.org/2000/svg"><text>Program</text></svg>',
    cfgSvg:
      '<svg xmlns="http://www.w3.org/2000/svg"><text>ENTRY</text></svg>',
    warnings: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

function makeService(overrides: Partial<Service> = {}): Service {
  return {
    generate: vi.fn(async () => generated),
    scan: vi.fn(async () => scanned),
    compile: vi.fn(async () => compiled()),
    ...overrides,
  };
}

function makeSlots() {
  const mounts = {} as Record<keyof Slots, Mock<Mount>>;
  const cleanups = {} as Record<keyof Slots, Mock<() => void>>;
  for (const name of [
    "files",
    "lexer",
    "grammar",
    "diagnostics",
    "ir",
  ] as const) {
    cleanups[name] = vi.fn<() => void>();
    mounts[name] = vi.fn<Mount>((root: HTMLElement, host: Host) => {
      root.textContent = `mounted:${name}`;
      root.dataset.ready = String(Boolean(host.get().files.source));
      const unsubscribe = host.subscribe(() => undefined);
      return () => {
        unsubscribe();
        cleanups[name]!();
      };
    });
  }
  return { slots: mounts as unknown as Slots, mounts, cleanups };
}

const mountedRoots: { root: HTMLElement; stop: () => Promise<void> }[] = [];

function mount(service: Service, slots: Slots) {
  const root = document.createElement("div");
  document.body.append(root);
  let stopped = false;
  let dispose!: () => void;
  act(() => {
    dispose = start(root, service, slots);
  });
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await act(async () => {
      dispose();
    });
    root.remove();
  };
  mountedRoots.push({ root, stop });
  return {
    root,
    stop,
  };
}

beforeEach(() => {
  editorControl.instances.splice(0);
  editorControl.failNext = null;
});

afterEach(async () => {
  for (const mounted of mountedRoots.splice(0).reverse()) {
    await mounted.stop();
  }
  vi.clearAllMocks();
});

describe("workbench start and slots", () => {
  it("mounts all five replaceable slots and unsubscribes them on disposal", async () => {
    const { slots, mounts, cleanups } = makeSlots();
    const { root, stop } = mount(makeService(), slots);

    await waitFor(() => {
      for (const name of Object.keys(mounts)) {
        expect(mounts[name as keyof Slots]).toHaveBeenCalledTimes(1);
      }
    });
    for (const name of [
      "files",
      "lexer",
      "grammar",
      "diagnostics",
      "ir",
    ] as const) {
      expect(
        root.querySelector(`[data-slot="${name}"]`)?.textContent,
      ).toBe(`mounted:${name}`);
      const call = mounts[name]!.mock.calls[0]!;
      expect(call[0]).toBeInstanceOf(HTMLElement);
      expect(call[1].get().files["grammar.json"]).toContain("productions");
    }

    await stop();
    for (const cleanup of Object.values(cleanups)) {
      expect(cleanup).toHaveBeenCalledTimes(1);
    }
    expect(root.childElementCount).toBe(0);
  });
});

describe("workbench operations and stale control", () => {
  it("distinguishes generated, busy and success states and blocks duplicates", async () => {
    const pendingCompile = deferred<Compiled>();
    const compile = vi.fn<Service["compile"]>(
      () => pendingCompile.promise,
    );
    const service = makeService({ compile });
    const { slots } = makeSlots();
    const { root } = mount(service, slots);
    const view = within(root);

    const generateButton = await view.findByTestId("run-generate");
    const scanButton = view.getByTestId("run-scan");
    const compileButton = view.getByTestId("run-compile");
    expect(view.getByTestId("workbench-status").dataset.status).toBe(
      "ungenerated",
    );
    expect((scanButton as HTMLButtonElement).disabled).toBe(true);
    expect((compileButton as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(generateButton);
    await waitFor(() => {
      expect(view.getByTestId("workbench-status").dataset.status).toBe(
        "generated",
      );
    });
    expect((scanButton as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(compileButton);
    await waitFor(() => {
      expect(view.getByTestId("workbench-status").dataset.status).toBe(
        "busy",
      );
    });
    fireEvent.click(compileButton);
    expect(compile).toHaveBeenCalledTimes(1);
    expect((compileButton as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pendingCompile.resolve(compiled());
    });
    await waitFor(() => {
      expect(view.getByTestId("workbench-status").dataset.status).toBe(
        "success",
      );
    });
    expect(view.getByTestId("ast-json").textContent).toContain(
      '"kind": "Program"',
    );
  });

  it("marks editor changes stale while keeping old artifacts visibly non-current", async () => {
    const service = makeService();
    const { slots } = makeSlots();
    const { root } = mount(service, slots);
    const view = within(root);

    fireEvent.click(await view.findByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-scan").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("ast-json");

    await waitFor(() => {
      expect(editorControl.instances).toHaveLength(1);
    });
    act(() => {
      editorControl.instances[0]!.emit("int z = 9; write(z);\n");
    });
    await waitFor(() => {
      expect(view.getByTestId("workbench-status").dataset.status).toBe(
        "stale",
      );
    });
    expect(view.getByTestId("stale-banner").textContent).toContain(
      "过期结果",
    );
    expect(view.getByTestId("ast-json")).toBeTruthy();
    expect(editorControl.instances[0]!.syncFiles).toHaveBeenCalled();
  });
});

describe("results and diagnostics", () => {
  it("clears old AST artifacts on syntax failure and exposes retained tokens", async () => {
    const failure: Failure = {
      ok: false,
      diagnostics: [
        {
          stage: "parse",
          file: "source",
          start: [2, 4],
          message: "unexpected ;",
          productionId: 13,
        },
      ],
      tokens: scanned.tokens,
    };
    const compile = vi
      .fn<Service["compile"]>()
      .mockResolvedValueOnce(compiled())
      .mockResolvedValueOnce(failure);
    const { slots } = makeSlots();
    const { root } = mount(makeService({ compile }), slots);
    const view = within(root);

    fireEvent.click(await view.findByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-compile").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("ast-json");

    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("failure-details");
    expect(view.queryByTestId("ast-json")).toBeNull();
    expect(view.getByTestId("failure-tokens").textContent).toContain("EOF");
    expect(view.getByTestId("failure-details").textContent).toContain(
      "productionId 13",
    );

    await waitFor(() => {
      expect(editorControl.instances).toHaveLength(1);
    });
    fireEvent.click(
      view.getByRole("button", { name: /parse · source · 2:4/ }),
    );
    await waitFor(() => {
      expect(editorControl.instances[0]!.setFile).toHaveBeenCalledWith(
        "source",
      );
      expect(editorControl.instances[0]!.focus).toHaveBeenCalledWith([2, 4]);
    });
  });

  it("shows a render warning and keeps AST JSON available when SVG is null", async () => {
    const result = compiled({
      astSvg: null,
      cfgSvg: null,
      warnings: [
        {
          stage: "render",
          file: "ast.svg",
          start: null,
          message: "renderer offline",
        },
      ],
    });
    const { slots } = makeSlots();
    const { root } = mount(
      makeService({ compile: vi.fn(async () => result) }),
      slots,
    );
    const view = within(root);
    fireEvent.click(await view.findByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-compile").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("compile-warnings");
    expect(view.getByTestId("compile-warnings").textContent).toContain(
      "renderer offline",
    );
    expect(view.getByTestId("ast-json")).toBeTruthy();

    fireEvent.click(view.getByRole("tab", { name: "AST SVG" }));
    expect(view.getByTestId("ast-svg-unavailable").textContent).toContain(
      "渲染失败",
    );
    expect(view.queryByTestId("ast-svg-image")).toBeNull();
  });

  it("loads SVG through an isolated image element", async () => {
    const { slots } = makeSlots();
    const { root } = mount(makeService(), slots);
    const view = within(root);
    fireEvent.click(await view.findByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-compile").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("ast-json");
    fireEvent.click(view.getByRole("tab", { name: "AST SVG" }));
    const image = (await view.findByTestId(
      "ast-svg-image",
    )) as HTMLImageElement;
    expect(image.getAttribute("src")).toMatch(
      /^(blob:|data:image\/svg\+xml)/,
    );
    expect(view.getByTestId("ast-svg-panel").querySelector("svg")).toBeNull();
  });
});

describe("keyboard and load failure handling", () => {
  it("switches editor and result tabs with arrow keys and global shortcuts", async () => {
    const service = makeService();
    const { slots } = makeSlots();
    const { root } = mount(service, slots);
    const view = within(root);
    fireEvent.click(await view.findByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-compile").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    await view.findByTestId("ast-json");
    await waitFor(() => {
      expect(editorControl.instances).toHaveLength(1);
    });

    const astJson = view.getByRole("tab", { name: "AST JSON" });
    astJson.focus();
    fireEvent.keyDown(astJson, { key: "ArrowRight" });
    expect(
      view.getByRole("tab", { name: "AST SVG" }).getAttribute(
        "aria-selected",
      ),
    ).toBe("true");

    const sourceTab = view.getByRole("tab", { name: /源码/ });
    fireEvent.click(sourceTab);
    const lexerTab = view.getByRole("tab", { name: /词法规则/ });
    lexerTab.focus();
    fireEvent.keyDown(lexerTab, { key: "ArrowRight" });
    await waitFor(() => {
      expect(view.getByTestId("mc-workbench").dataset.activeFile).toBe(
        "grammar.json",
      );
      expect(editorControl.instances[0]!.setFile).toHaveBeenCalledWith(
        "grammar.json",
      );
    });

    fireEvent.keyDown(window, { key: "2", altKey: true });
    await waitFor(() => {
      expect(view.getByTestId("mc-workbench").dataset.activeFile).toBe(
        "lexer.json",
      );
    });

    const calls = (service.compile as ReturnType<typeof vi.fn>).mock.calls
      .length;
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });
    await waitFor(() => {
      expect(
        (service.compile as ReturnType<typeof vi.fn>).mock.calls.length,
      ).toBe(calls + 1);
    });
  });

  it("reports a Monaco chunk failure while results remain usable", async () => {
    editorControl.failNext = new Error("chunk missing");
    const { slots } = makeSlots();
    const { root } = mount(makeService(), slots);
    const view = within(root);
    expect((await view.findByRole("alert")).textContent).toContain(
      "编辑器加载失败：chunk missing",
    );

    fireEvent.click(view.getByTestId("run-generate"));
    await waitFor(() => {
      expect(view.getByTestId("run-compile").hasAttribute("disabled")).toBe(
        false,
      );
    });
    fireEvent.click(view.getByTestId("run-compile"));
    expect((await view.findByTestId("ast-json")).textContent).toContain(
      '"Program"',
    );
  });
});

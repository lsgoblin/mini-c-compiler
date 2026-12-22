import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Service } from "../src/contract.ts";
import { createPlaceholderSlots } from "../src/placeholders.tsx";
import { LocalService } from "../src/local-service.ts";
import { start } from "../src/index.ts";

const editorControl = vi.hoisted(() => ({
  instances: [] as {
    syncFiles: ReturnType<typeof vi.fn>;
    focus: ReturnType<typeof vi.fn>;
    setFile: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }[],
}));

vi.mock("../src/monaco-runtime.ts", () => ({
  createLocalEditor(
    _container: HTMLElement,
    initialFiles: Record<string, string>,
    initialFile: string,
  ) {
    void initialFiles;
    void initialFile;
    const instance = {
      syncFiles: vi.fn(),
      focus: vi.fn(),
      setFile: vi.fn(),
      dispose: vi.fn(),
    };
    editorControl.instances.push(instance);
    return instance;
  },
}));

const roots: HTMLElement[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) root.remove();
  editorControl.instances.splice(0);
});

describe("placeholder slots and demo integration", () => {
  it("mounts five interactive placeholder panels and cleans them up", async () => {
    const local = new LocalService({
      newId: () => "placeholder-generation",
      render: async () => "<svg></svg>",
    });
    const service: Service = {
      generate: vi.fn((input) => local.generate(input)),
      scan: vi.fn((input) => local.scan(input)),
      compile: vi.fn((input) => local.compile(input)),
    };
    const slots = createPlaceholderSlots();
    const root = document.createElement("div");
    document.body.append(root);
    roots.push(root);
    let dispose!: () => void;
    act(() => {
      dispose = start(root, service, slots);
    });
    const view = within(root);

    await waitFor(() => {
      for (const name of [
        "files",
        "lexer",
        "grammar",
        "diagnostics",
        "ir",
      ]) {
        expect(view.getByTestId(`placeholder-${name}`)).toBeTruthy();
      }
    });
    await waitFor(() => {
      expect(editorControl.instances).toHaveLength(1);
    });

    fireEvent.click(view.getByRole("button", { name: "载入 hello" }));
    await waitFor(() => {
      expect(
        (view.getByLabelText("打开示例") as HTMLSelectElement).value,
      ).toBe("hello");
    });

    fireEvent.click(
      view.getByRole("button", { name: "定位源码 1:1" }),
    );
    await waitFor(() => {
      expect(editorControl.instances[0]!.focus).toHaveBeenCalledWith([1, 1]);
    });

    fireEvent.click(view.getByRole("button", { name: "触发生成" }));
    await waitFor(() => {
      expect(
        view.getByTestId("workbench-status").dataset.status,
      ).toBe("generated");
    });
    expect(service.generate).toHaveBeenCalledTimes(1);

    fireEvent.click(
      view.getByRole("button", { name: "切换 read / input" }),
    );
    await waitFor(() => {
      expect(view.getByTestId("workbench-status").dataset.status).toBe(
        "stale",
      );
    });
    expect(
      (view.getByTestId("run-compile") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(
      view.getByRole("button", { name: "恢复词法" }),
    );
    fireEvent.click(view.getByRole("button", { name: "触发生成" }));
    await waitFor(() => {
      expect(
        (view.getByTestId("run-compile") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(view.getByRole("button", { name: "编译并查看 AST" }));
    await waitFor(() => {
      expect(view.getByTestId("ast-json")).toBeTruthy();
    });

    await act(async () => {
      dispose();
    });
    expect(editorControl.instances[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(root.childElementCount).toBe(0);
  });
});

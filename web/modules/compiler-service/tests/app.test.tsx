import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app.tsx";
import { rootFiles, startServer } from "./support.ts";

const closers: Array<() => Promise<void>> = [];

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const close of closers.splice(0)) await close();
});

async function boot() {
  const server = await startServer();
  closers.push(server.close);
  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit) => {
      const raw =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      return realFetch(new URL(raw, server.baseUrl + "/").href, init);
    },
  );
  return server;
}

function statusOf(container: HTMLElement) {
  return container.querySelector(".compiler-status")?.textContent ?? "";
}

describe("compiler-service standalone app", () => {
  it("generates, compiles and offers the five artifacts", async () => {
    await boot();
    const user = userEvent.setup();
    const { container } = render(<App />);

    expect(statusOf(container)).toContain("尚未生成");

    await user.click(screen.getByRole("button", { name: "生成" }));
    await waitFor(() => expect(statusOf(container)).toContain("已生成"));
    expect(statusOf(container)).toContain("冲突 1");

    await user.click(screen.getByRole("button", { name: "编译" }));
    await waitFor(() =>
      expect(screen.getByTestId("compiler-tac").textContent).toBe(rootFiles.sumTac),
    );
    expect(screen.getByAltText("控制流图").getAttribute("src")).toMatch(
      /^data:image\/svg\+xml/,
    );
    const buttons = [
      ...container.querySelectorAll<HTMLButtonElement>("[data-artifact]"),
    ];
    expect(buttons).toHaveLength(5);
    expect(buttons.every((button) => !button.disabled)).toBe(true);

    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:artifact");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    await user.click(
      container.querySelector<HTMLButtonElement>('[data-artifact="tac.txt"]')!,
    );
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    const blob = createUrl.mock.calls[0][0] as Blob;
    expect(blob.size).toBe(new TextEncoder().encode(rootFiles.sumTac).length);
  });

  it("shows a failure, recovers after restoring rules and keeps working", async () => {
    await boot();
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole("tab", { name: "文法" }));
    fireEvent.change(screen.getByLabelText("文法"), {
      target: { value: "{" },
    });
    await user.click(screen.getByRole("button", { name: "生成" }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "请求失败" }),
      ).toBeTruthy(),
    );
    expect(screen.getAllByText(/文法 JSON 无法解析/).length).toBeGreaterThan(0);
    expect(
      (screen.getByRole("button", { name: "编译" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "恢复默认规则" }));
    await user.click(screen.getByRole("button", { name: "生成" }));
    await waitFor(() => expect(statusOf(container)).toContain("已生成"));
    await user.click(screen.getByRole("button", { name: "编译" }));
    await waitFor(() =>
      expect(screen.getByTestId("compiler-tac").textContent).toBe(rootFiles.sumTac),
    );
  });

  it("marks the result stale after an edit and blocks downloads", async () => {
    await boot();
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole("button", { name: "生成" }));
    await waitFor(() => expect(statusOf(container)).toContain("已生成"));
    await user.click(screen.getByRole("button", { name: "编译" }));
    await waitFor(() => expect(screen.getByTestId("compiler-tac")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("源码"), {
      target: { value: "int y = 2; write(y);" },
    });
    expect(screen.getByText("结果已过期")).toBeTruthy();
    const buttons = [
      ...container.querySelectorAll<HTMLButtonElement>("[data-artifact]"),
    ];
    expect(buttons.every((button) => button.disabled)).toBe(true);

    await user.click(screen.getByRole("button", { name: "编译" }));
    await waitFor(() =>
      expect(screen.getByTestId("compiler-tac").textContent).toBe(
        "decl y\ny = 2\nwrite y\n",
      ),
    );
    expect(screen.queryByText("结果已过期")).toBeNull();
  });

  it("switches to the hello sample and compiles it", async () => {
    await boot();
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "hello.mc" }));
    await user.click(screen.getByRole("button", { name: "生成" }));
    await user.click(screen.getByRole("button", { name: "编译" }));
    await waitFor(() =>
      expect(screen.getByTestId("compiler-tac").textContent).toBe(
        "decl x\nx = 1\nwrite x\n",
      ),
    );
  });
});

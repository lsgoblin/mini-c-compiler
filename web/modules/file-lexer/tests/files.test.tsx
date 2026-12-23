import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileAsText } from "../src/file-io";
import { files } from "../src/panels/files";
import { HELLO_SOURCE, SUM_SOURCE } from "../src/samples";
import { MockHost } from "./mock-host";
import { mountPanel } from "./helpers";

describe("file operations", () => {
  it("切换空程序、hello、sum.mc 并调用 edit", async () => {
    const host = new MockHost();
    const { unmount } = await mountPanel(files, host);
    fireEvent.click(screen.getByRole("button", { name: "空程序" }));
    expect(host.editCalls.at(-1)).toEqual({ file: "source", text: "" });
    fireEvent.click(screen.getByRole("button", { name: "sum.mc" }));
    expect(host.editCalls.at(-1)).toEqual({
      file: "source",
      text: SUM_SOURCE,
    });
    fireEvent.click(screen.getByRole("button", { name: "hello" }));
    expect(host.editCalls.at(-1)).toEqual({
      file: "source",
      text: HELLO_SOURCE,
    });
    expect(host.focusCalls.at(-1)).toEqual({
      file: "source",
      start: null,
    });
    await unmount();
  });

  it("未保存修改时取消切换会保留原文", async () => {
    const host = new MockHost();
    const { unmount } = await mountPanel(files, host);
    await act(async () => {
      host.setState({ files: { ...host.get().files, source: "changed" } });
    });
    expect(screen.getByText("未保存")).toBeTruthy();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "hello" }));
    expect(confirm).toHaveBeenCalled();
    expect(host.editCalls).toHaveLength(0);
    expect(host.get().files.source).toBe("changed");
    confirm.mockRestore();
    await unmount();
  });

  it("确认放弃后切换样例", async () => {
    const host = new MockHost();
    const { unmount } = await mountPanel(files, host);
    await act(async () => {
      host.setState({ files: { ...host.get().files, source: "changed" } });
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "hello" }));
    expect(host.editCalls.at(-1)).toEqual({
      file: "source",
      text: HELLO_SOURCE,
    });
    confirm.mockRestore();
    await unmount();
  });

  it("导入 UTF-8 源码文件", async () => {
    const host = new MockHost();
    const { container, unmount } = await mountPanel(files, host);
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const user = userEvent.setup();
    await user.upload(
      input,
      new File(["int y = 2;"], "y.mc", { type: "text/plain" }),
    );
    await waitFor(() => {
      expect(host.editCalls.at(-1)).toEqual({
        file: "source",
        text: "int y = 2;",
      });
    });
    expect(screen.getByText("已导入 y.mc")).toBeTruthy();
    await unmount();
  });

  it("保存后导出再导入保持源码一致", async () => {
    const host = new MockHost();
    const { unmount } = await mountPanel(files, host);
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    let blob: Blob | undefined;
    const createObjectURL = vi.fn((value: Blob) => {
      blob = value;
      return "blob:test";
    });
    const revokeObjectURL = vi.fn();
    const click = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectURL,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectURL,
      configurable: true,
    });
    HTMLAnchorElement.prototype.click = click;

    try {
      fireEvent.click(screen.getByRole("button", { name: "保存源码" }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
      expect(click).toHaveBeenCalledTimes(1);
      expect(blob).toBeDefined();
      expect(blob!.type).toContain("utf-8");

      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob!, "utf-8");
      });
      expect(text).toBe(HELLO_SOURCE);
      const imported = await readFileAsText(
        new File([text], "roundtrip.mc", { type: "text/plain" }),
      );
      expect(imported).toBe(HELLO_SOURCE);
    } finally {
      Object.defineProperty(URL, "createObjectURL", {
        value: originalCreate,
        configurable: true,
      });
      Object.defineProperty(URL, "revokeObjectURL", {
        value: originalRevoke,
        configurable: true,
      });
      HTMLAnchorElement.prototype.click = originalClick;
    }
    await unmount();
  });
});

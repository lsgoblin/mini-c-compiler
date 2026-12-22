import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Demo } from "../src/demo";

describe("W01/W09 独立演示页", () => {
  it("点击 Token 将源码文本框定位到对应位置，EOF 定位到末尾", () => {
    render(<Demo />);
    const textarea = screen.getByLabelText("源码") as HTMLTextAreaElement;
    const rows = screen.getAllByTestId("token-row");

    fireEvent.click(rows[1]!);
    expect(textarea.selectionStart).toBe(4);

    fireEvent.click(rows[10]!);
    expect(textarea.selectionStart).toBe(20);
  });
});

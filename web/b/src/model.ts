import { findNodeAtLocation, parseTree } from "jsonc-parser";
import type { Pos, Production } from "../../../src/shared/types";
export { default as standard } from "../../../rules/grammar.json?raw";
export type {
  Host,
  Issue,
  Mount,
  FileKey,
  State,
} from "../../../docs/projects/contract";

export function rules(text: string): Production[] {
  try {
    const ps = JSON.parse(text)?.productions;
    return Array.isArray(ps)
      ? ps.filter(
          (p) =>
            Number.isInteger(p?.id) &&
            typeof p.lhs === "string" &&
            Array.isArray(p.rhs) &&
            p.rhs.every((s: unknown) => typeof s === "string"),
        )
      : [];
  } catch {
    return [];
  }
}
export function locate(text: string, id: number): Pos | null {
  const tree = parseTree(text);
  if (!tree) return null;
  const list = findNodeAtLocation(tree, ["productions"])?.children;
  const node = list?.findLast(
    (n) => findNodeAtLocation(n, ["id"])?.value === id,
  );
  if (!node) return null;
  const lines = text.slice(0, node.offset).split(/\r\n?|\n/);
  return [lines.length, Array.from(lines.at(-1)!).length + 1];
}
export function offset(text: string, [line, column]: Pos) {
  const lines = text.split("\n");
  return Math.min(
    text.length,
    lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) +
      Array.from(lines[line - 1] ?? "")
        .slice(0, column - 1)
        .join("").length,
  );
}

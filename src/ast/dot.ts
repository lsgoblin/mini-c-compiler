import type { CFG, Expr, Stmt, Program } from "../shared/types.js";
import { line } from "../ir/code.js";
const quote = (s: string) => JSON.stringify(s);
const head =
  'digraph G { graph [pad=.25, nodesep=.35]; node [shape=box style="rounded,filled" color="#22776c" fillcolor="#edf9f6" fontname="Helvetica"]; edge [color="#46647b" fontname="Helvetica" fontsize=11];';
export function astDot(root: Program) {
  const dot = [head];
  let n = 0;
  function visit(node: Program | Stmt | Expr, parent?: string, role = "") {
    const id = "n" + n++;
    const name =
      "name" in node
        ? node.name
        : "op" in node
          ? node.op
          : "lexeme" in node
            ? node.lexeme
            : "";
    dot.push(id + " [label=" + quote((node.kind + " " + name).trim()) + "];");
    if (parent)
      dot.push(parent + " -> " + id + " [label=" + quote(role) + "];");
    if ("statements" in node)
      node.statements.forEach((s, i) => visit(s, id, String(i + 1)));
    if ("value" in node && node.value) visit(node.value, id, "value");
    if ("condition" in node) visit(node.condition, id, "condition");
    if (node.kind === "If") {
      visit(node.thenBranch, id, "then");
      if (node.elseBranch) visit(node.elseBranch, id, "else");
    }
    if (node.kind === "While") visit(node.body, id, "body");
    if (node.kind === "Binary") {
      visit(node.left, id, "left");
      visit(node.right, id, "right");
    }
  }
  visit(root);
  return dot.join("\n") + "}";
}
export function cfgDot(graph: CFG) {
  return [
    head,
    ...graph.blocks.map(
      (b) =>
        b.id +
        " [label=" +
        quote([b.id, ...b.instructions.map(line)].join("\n")) +
        "];",
    ),
    ...graph.edges.map(
      (e) => e.from + " -> " + e.to + " [label=" + quote(e.role) + "];",
    ),
    "}",
  ].join("\n");
}
export async function renderSvg(dot: string) {
  const { instance } = await import("@viz-js/viz");
  return (await instance()).renderString(dot, { format: "svg" });
}

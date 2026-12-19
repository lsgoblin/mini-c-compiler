import {
  check,
  type Instr,
  type Expr,
  type Stmt,
  type Program,
  type CFG,
} from "../shared/types.js";
export function lower(root: Program) {
  const code: Instr[] = [];
  let temp = 0,
    label = 0;
  const fresh = () => "L" + ++label;
  function value(e: Expr): string {
    if (e.kind === "Identifier") return e.name;
    if (e.kind === "Number") return e.lexeme;
    const left = value(e.left),
      right = value(e.right),
      dest = "%t" + ++temp;
    code.push({ kind: "binary", dest, left, right, op: e.op });
    return dest;
  }
  function emit(s: Stmt) {
    switch (s.kind) {
      case "Block":
        s.statements.forEach(emit);
        break;
      case "VarDecl":
      case "Assign":
        if (s.kind === "VarDecl") code.push({ kind: "decl", name: s.name });
        if (s.value)
          code.push({ kind: "copy", dest: s.name, value: value(s.value) });
        break;
      case "Read":
        code.push({ kind: "read", name: s.name });
        break;
      case "Write":
        code.push({ kind: "write", value: value(s.value) });
        break;
      case "While": {
        const head = fresh(),
          end = fresh();
        code.push({ kind: "label", label: head });
        code.push({ kind: "ifFalse", value: value(s.condition), label: end });
        emit(s.body);
        code.push({ kind: "goto", label: head }, { kind: "label", label: end });
        break;
      }
      case "If": {
        const no = fresh(),
          end = s.elseBranch ? fresh() : no;
        code.push({ kind: "ifFalse", value: value(s.condition), label: no });
        emit(s.thenBranch);
        if (s.elseBranch) {
          code.push({ kind: "goto", label: end }, { kind: "label", label: no });
          emit(s.elseBranch);
        }
        code.push({ kind: "label", label: end });
      }
    }
  }
  root.statements.forEach(emit);
  return code;
}
export function line(i: Instr) {
  switch (i.kind) {
    case "read":
    case "decl":
      return i.kind + " " + i.name;
    case "copy":
      return i.dest + " = " + i.value;
    case "binary":
      return [i.dest, "=", i.left, i.op, i.right].join(" ");
    case "write":
      return "write " + i.value;
    case "label":
      return i.label + ":";
    case "goto":
      return "goto " + i.label;
    case "ifFalse":
      return "ifFalse " + i.value + " goto " + i.label;
  }
}
export function formatTac(code: Instr[]) {
  return code.map((i) => line(i) + "\n").join("");
}
export function buildCFG(code: Instr[]): CFG {
  const blocks: CFG["blocks"] = [{ id: "ENTRY", instructions: [] }],
    edges: CFG["edges"] = [],
    labels = new Map<string, string>();
  let leader = true;
  for (const i of code) {
    if (leader || i.kind === "label")
      blocks.push({ id: "B" + (blocks.length - 1), instructions: [] });
    const b = blocks.at(-1)!;
    if (i.kind === "label") {
      check(!labels.has(i.label), "duplicate label " + i.label);
      labels.set(i.label, b.id);
    }
    b.instructions.push(i);
    leader = i.kind === "goto" || i.kind === "ifFalse";
  }
  blocks.push({ id: "EXIT", instructions: [] });
  blocks.slice(0, -1).forEach(({ id: from, instructions }, j) => {
    const last = instructions.at(-1);
    if (last?.kind === "goto" || last?.kind === "ifFalse") {
      const to = labels.get(last.label);
      check(to, "missing label " + last.label);
      edges.push({ from, to, role: last.kind === "goto" ? "jump" : "false" });
      if (last.kind === "goto") return;
    }
    edges.push({
      from,
      to: blocks[j + 1]!.id,
      role: last?.kind === "ifFalse" ? "true" : "next",
    });
  });
  return { blocks, edges };
}

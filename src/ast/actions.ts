import {
  check,
  type Grammar,
  type Reduce,
  type Stmt,
  type Expr,
  type Token,
  type Op,
} from "../shared/types.js";
// Symbol roles keep a token from being used as a statement or an expression.
const roles = new Map<string, string>();
for (const [role, names] of Object.entries({
  P: "S Program",
  L: "StatementList",
  S: "Statement VarDecl AssignStmt CompoundStmt IfStmt WhileStmt ReadStmt WriteStmt",
  E: "Expr RelExpr AddExpr Term Factor",
}))
  for (const name of names.split(" ")) roles.set(name, role);
const shapes = new Map(
  Object.entries({
    program: "P L",
    prepend: "L S L",
    emptyList: "L",
    decl: "S int IDENT ;",
    initDecl: "S int IDENT = E ;",
    assign: "S IDENT = E ;",
    block: "S { L }",
    if: "S if ( E ) S",
    ifElse: "S if ( E ) S else S",
    while: "S while ( E ) S",
    read: "S read ( IDENT ) ;",
    write: "S write ( E ) ;",
    identifier: "E IDENT",
    number: "E NUMBER",
    group: "E ( E )",
  }),
);
const ops = "+ - * / < > == != <= >=".split(" ");
export function validateGrammar(
  input: unknown,
  terminals: string[],
): asserts input is Grammar {
  const g = input as Grammar;
  check(g && Array.isArray(g.productions), "invalid grammar");
  const ids = new Set<number>(),
    seen = new Set<string>(),
    names = new Set(g.productions.map((p) => p?.lhs));
  check(names.has(g.start) && roles.get(g.start) === "P", "invalid start");
  for (const p of g.productions) {
    const msg = "production " + p?.id + " ";
    check(
      p &&
        Number.isSafeInteger(p.id) &&
        p.id > 0 &&
        !ids.has(p.id) &&
        Array.isArray(p.rhs) &&
        roles.has(p.lhs) &&
        !terminals.includes(p.lhs),
      msg + "invalid id or lhs",
    );
    ids.add(p.id);
    const key = JSON.stringify([p.lhs, p.rhs]);
    check(!seen.has(key), msg + "duplicate");
    seen.add(key);
    for (const x of p.rhs)
      check(
        names.has(x) ||
          (!roles.has(x) &&
            !["P", "S", "L", "E"].includes(x) &&
            !/\s/.test(x) &&
            terminals.includes(x)),
        msg + "unknown symbol " + x,
      );
    const role = roles.get(p.lhs)!;
    const shape = [role, ...p.rhs.map((x) => roles.get(x) ?? x)].join(" ");
    const expected =
      p.action === "pass"
        ? role + " " + role
        : p.action === "binary" && ops.includes(p.rhs[1]!)
          ? "E E " + p.rhs[1] + " E"
          : shapes.get(p.action);
    check(shape === expected, msg + "invalid action or shape " + p.action);
  }
}
export const reduce: Reduce = ({ action }, v, span) => {
  const expr = (i: number) => v[i] as Expr,
    stmt = (i: number) => v[i] as Stmt,
    text = (i: number) => (v[i] as Token).lexeme;
  switch (action) {
    case "pass":
      return v[0]!;
    case "program": {
      const statements = v[0] as Stmt[];
      return {
        kind: "Program",
        statements,
        start: statements[0]?.start ?? span.start,
        end: statements.at(-1)?.end ?? span.end,
      };
    }
    case "emptyList":
      return [];
    case "prepend":
      return [stmt(0), ...(v[1] as Stmt[])];
    case "decl":
    case "initDecl":
      return {
        ...span,
        kind: "VarDecl",
        name: text(1),
        value: action === "decl" ? null : expr(3),
      };
    case "assign":
      return { ...span, kind: "Assign", name: text(0), value: expr(2) };
    case "block":
      return { ...span, kind: "Block", statements: v[1] as Stmt[] };
    case "if":
    case "ifElse":
      return {
        ...span,
        kind: "If",
        condition: expr(2),
        thenBranch: stmt(4),
        elseBranch: action === "if" ? null : stmt(6),
      };
    case "while":
      return { ...span, kind: "While", condition: expr(2), body: stmt(4) };
    case "read":
      return { ...span, kind: "Read", name: text(2) };
    case "write":
      return { ...span, kind: "Write", value: expr(2) };
    case "identifier":
      return { ...span, kind: "Identifier", name: text(0) };
    case "number":
      return { ...span, kind: "Number", lexeme: text(0) };
    case "group":
      return expr(1);
    case "binary":
      return {
        ...span,
        kind: "Binary",
        op: (v[1] as Token).kind as Op,
        left: expr(0),
        right: expr(2),
      };
    default:
      throw Error("unknown action " + action);
  }
};

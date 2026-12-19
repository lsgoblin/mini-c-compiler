export type Pos = readonly [line: number, column: number];
export type Span = { start: Pos; end: Pos };
export type Token = Span & { kind: string; lexeme: string };
export type Header = { schemaVersion: 1; generationId: string };
export type Rule = { kind: string; pattern: string; skip?: boolean };
export type State = {
  edges: [lo: number, hi: number, target: number][];
  accept: null | { rule: number; kind: string; skip: boolean };
};
export type Scanner = Header & { initial: number; states: State[] };
export type Production = {
  id: number;
  lhs: string;
  rhs: string[];
  action: string;
};
export type Grammar = { start: string; productions: Production[] };
export type Action =
  | { kind: "shift"; to: number }
  | { kind: "reduce"; id: number }
  | { kind: "accept" };
export type Row = {
  action: Record<string, Action>;
  goto: Record<string, number>;
};
export type Parser = Header & Grammar & { rows: Row[] };
export type Conflict = {
  state: number;
  lookahead: string;
  candidates: Action[];
  chosen: Action | null;
  reason: string;
};
export type Op = "+" | "-" | "*" | "/" | "<" | ">" | "<=" | ">=" | "==" | "!=";
export type Expr = Span &
  (
    | { kind: "Identifier"; name: string }
    | { kind: "Number"; lexeme: string }
    | { kind: "Binary"; op: Op; left: Expr; right: Expr }
  );
export type Stmt = Span &
  (
    | { kind: "VarDecl"; name: string; value: Expr | null }
    | { kind: "Assign"; name: string; value: Expr }
    | { kind: "Block"; statements: Stmt[] }
    | { kind: "If"; condition: Expr; thenBranch: Stmt; elseBranch: Stmt | null }
    | { kind: "While"; condition: Expr; body: Stmt }
    | { kind: "Read"; name: string }
    | { kind: "Write"; value: Expr }
  );
export type Program = Span & { kind: "Program"; statements: Stmt[] };
export type Value = Token | Expr | Stmt | Stmt[] | Program;
export type Reduce = (
  rule: Production,
  rhs: readonly Value[],
  span: Span,
) => Value;
export type Instr =
  | { kind: "decl" | "read"; name: string }
  | { kind: "write"; value: string }
  | { kind: "copy"; dest: string; value: string }
  | { kind: "binary"; dest: string; op: Op; left: string; right: string }
  | { kind: "label" | "goto"; label: string }
  | { kind: "ifFalse"; value: string; label: string };
export type CFG = {
  blocks: { id: string; instructions: Instr[] }[];
  edges: {
    from: string;
    to: string;
    role: "true" | "false" | "next" | "jump";
  }[];
};
export type Diagnostic = {
  stage: string;
  file: string;
  start: Pos | null;
  message: string;
};
export class SourceError extends Error {
  constructor(
    public start: Pos,
    message: string,
  ) {
    super(message);
  }
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}

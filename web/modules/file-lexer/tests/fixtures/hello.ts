import type {
  Program,
  Token,
  Instr,
} from "../../../../../src/shared/types.js";
const fields: [string, string, number][] = [
  ["int", "int", 1],
  ["IDENT", "x", 5],
  ["=", "=", 7],
  ["NUMBER", "1", 9],
  [";", ";", 10],
  ["write", "write", 12],
  ["(", "(", 17],
  ["IDENT", "x", 18],
  [")", ")", 19],
  [";", ";", 20],
  ["EOF", "", 21],
];
export const tokens: Token[] = fields.map(([kind, lexeme, c]) => ({
  kind,
  lexeme,
  start: [1, c],
  end: [1, c + lexeme.length],
}));
export const root: Program = {
  kind: "Program",
  start: [1, 1],
  end: [1, 21],
  statements: [
    {
      kind: "VarDecl",
      name: "x",
      start: [1, 1],
      end: [1, 11],
      value: { kind: "Number", lexeme: "1", start: [1, 9], end: [1, 10] },
    },
    {
      kind: "Write",
      start: [1, 12],
      end: [1, 21],
      value: { kind: "Identifier", name: "x", start: [1, 18], end: [1, 19] },
    },
  ],
};
export const code: Instr[] = [
  { kind: "decl", name: "x" },
  { kind: "copy", dest: "x", value: "1" },
  { kind: "write", value: "x" },
];

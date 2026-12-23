import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tokens, root, code } from "./fixtures/hello.js";
import { buildScanner } from "../src/lexer/build.js";
import { scan } from "../src/lexer/scan.js";
import { buildParser, sets } from "../src/parser/build.js";
import { parse } from "../src/parser/parse.js";
import { reduce, validateGrammar } from "../src/ast/actions.js";
import { buildCFG, lower } from "../src/ir/code.js";
import { validateTables } from "../src/shared/tables.js";
import type { Grammar, Rule } from "../src/shared/types.js";
const header = { schemaVersion: 1, generationId: "test" } as const;
const read = (f: string) => readFileSync(f, "utf8");
const rules: Rule[] = JSON.parse(read("rules/lexer.json")),
  grammar: Grammar = JSON.parse(read("rules/grammar.json"));
const kinds = rules.filter((r) => !r.skip).map((r) => r.kind);
const scanner = buildScanner(rules, header),
  { table, conflicts } = buildParser(grammar, kinds, header);
test("T01–05 shared fixtures and reductions", () => {
  assert.deepEqual(scan(scanner, read("tests/fixtures/hello.mc")), tokens);
  const ids: number[] = [];
  assert.deepEqual(
    parse(table, tokens, (p, v, s) => {
      ids.push(p.id);
      return reduce(p, v, s);
    }),
    root,
  );
  assert.ok(ids.includes(13) && ids.includes(20));
  const coverage = new Map<number, string>();
  const corpus =
    read("web/shared/samples/sum.mc") +
    "if(n<3) write((6/2)*3); else write(n==1); write(n!=0); write(n<=1); write(n>=0);";
  parse(table, scan(scanner, corpus), (p, v, s) => {
    coverage.set(p.id, p.action);
    return reduce(p, v, s);
  });
  const expected = [
    "pass",
    "program",
    "prepend",
    "emptyList",
    ...Array(7).fill("pass"),
    "decl",
    "initDecl",
    "assign",
    "block",
    "if",
    "ifElse",
    "while",
    "read",
    "write",
    "pass",
    ...Array(6).fill("binary"),
    "pass",
    "binary",
    "binary",
    "pass",
    "binary",
    "binary",
    "pass",
    "identifier",
    "number",
    "group",
  ];
  assert.deepEqual(
    [...coverage].sort(([a], [b]) => a - b),
    expected.map((action, i) => [i + 1, action]),
  );
  assert.deepEqual(lower(root), code);
  assert.deepEqual(
    buildCFG(code).blocks.map((b) => b.id),
    ["ENTRY", "B0", "EXIT"],
  );
});
test("T06–08 partition equivalence, priority, rollback, split CRLF", () => {
  const raw = buildScanner(rules, header, false);
  assert.ok(raw.states.length > scanner.states.length);
  for (const source of [
    read("web/shared/samples/sum.mc"),
    "if ifx == = <= >= != * + / - 000",
    "\r\n\t",
    ...kinds.filter((k) => !["IDENT", "NUMBER"].includes(k)),
  ])
    assert.deepEqual(scan(raw, source), scan(scanner, source));
  for (const pattern of ["[z-a]", "(a", "(a*)+", "[]", "\\", "a|"])
    assert.throws(
      () => buildScanner([{ pattern, kind: "A" }], header),
      /lexer\[0\]/,
    );
  const custom = buildScanner(
    ["a(b|c)+d", "a", "b", "\r", "\n", "🐈"].map((pattern) => ({
      kind: pattern,
      pattern,
    })),
    header,
  );
  assert.deepEqual(
    scan(custom, "abb").map((t) => t.kind),
    ["a", "b", "b", "EOF"],
  );
  assert.deepEqual(scan(custom, "\r\n🐈").at(-1)?.start, [2, 2]);
  assert.equal(scan(custom, "abcd")[0]?.lexeme, "abcd");
});
test("T09–13 deterministic states, invalid actions and references", () => {
  const { nullable, follow, first } = sets(grammar);
  assert.ok(
    nullable.has("S") &&
      first.get("S")!.has("int") &&
      follow.get("S")!.has("EOF"),
  );
  assert.equal(table.rows.length, 77);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.chosen?.kind, "shift");
  assert.deepEqual(buildParser(grammar, kinds, header), { table, conflicts });
  assert.deepEqual(
    grammar.productions.map((p) => p.id),
    Array.from({ length: 37 }, (_, i) => i + 1),
  );
  for (const action of ["unknown", "decl"]) {
    const g = structuredClone(grammar);
    g.productions[0]!.action = action;
    assert.throws(() => validateGrammar(g, kinds), /production 1/);
  }
  const g = structuredClone(grammar);
  g.productions.push({ id: 38, lhs: "Expr", rhs: ["Factor"], action: "pass" });
  assert.throws(() => buildParser(g, kinds, header), /SLR conflict/);
  validateTables(scanner, table);
  const bad = structuredClone(scanner);
  bad.states[0]!.edges.push([0, 1, 999]);
  assert.throws(() => validateTables(bad, table));
  const broken = structuredClone(table);
  broken.rows[0]!.action.int = { kind: "reduce", id: 999 };
  assert.throws(() => validateTables(scanner, broken));
});
test("T14–17 spans, manual callbacks, branches, label checks", () => {
  const span = { start: [1, 1], end: [1, 2] } as const;
  const t = tokens[1]!,
    e = root.statements[0]!,
    x = reduce(grammar.productions[34]!, [t], span);
  const cases: [number, Parameters<typeof reduce>[1], string][] = [
    [12, [t, t, t], "VarDecl"],
    [16, [t, t, x, t, e], "If"],
    [17, [t, t, x, t, e, t, e], "If"],
    [18, [t, t, x, t, e], "While"],
    [19, [t, t, t, t, t], "Read"],
    [20, [t, t, x, t, t], "Write"],
    [37, [t, x, t], "Identifier"],
    [29, [x, { ...t, kind: "+", lexeme: "+" }, x], "Binary"],
  ];
  for (const [id, v, kind] of cases) {
    const node = reduce(grammar.productions[id - 1]!, v, span);
    assert.ok(!Array.isArray(node) && node.kind === kind);
  }
  assert.deepEqual(reduce(grammar.productions[3]!, [], span), []);
  const p = parse(table, scan(scanner, "write((01)+2);  "), reduce);
  assert.deepEqual(p.end, [1, 15]);
  const w = p.statements[0];
  assert.ok(w?.kind === "Write" && w.value.kind === "Binary");
  assert.deepEqual(w.value.start, [1, 7]);
  assert.deepEqual(w.value.left.start, [1, 8]);
  assert.deepEqual(buildCFG([]).edges, [
    { from: "ENTRY", to: "EXIT", role: "next" },
  ]);
  assert.throws(() => buildCFG([{ kind: "goto", label: "a" }]));
  assert.throws(() =>
    buildCFG([
      { kind: "label", label: "a" },
      { kind: "label", label: "a" },
    ]),
  );
});

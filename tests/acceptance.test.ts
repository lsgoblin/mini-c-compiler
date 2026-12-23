import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  existsSync,
  copyFileSync,
  cpSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { tokens, root } from "./fixtures/hello.js";
import type { Grammar, Rule, Token } from "../src/shared/types.js";

const cwd = realpathSync(mkdtempSync(join(tmpdir(), "mini c-")));
after(() => rmSync(cwd, { recursive: true, force: true }));
symlinkSync(resolve("node_modules"), join(cwd, "node_modules"), "dir");
let count = 0;
const fresh = () => join(cwd, String(++count));
const read = (f: string) => readFileSync(f, "utf8");
const data = (f: string) => JSON.parse(read(f));
const hello = read("tests/fixtures/hello.mc"),
  sum = read("web/shared/samples/sum.mc");
const rules: Rule[] = data("rules/lexer.json"),
  g: Grammar = data("rules/grammar.json");
function run(args: string[], status = 0) {
  const r = spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
  assert.equal(r.status, status, r.stderr + " " + args.join(" "));
  if (status) {
    assert.equal(r.stdout, "");
    assert.equal(r.stderr.trim().split("\n").length, 1);
    const d = JSON.parse(r.stderr);
    assert.deepEqual(Object.keys(d).sort(), [
      "file",
      "message",
      "stage",
      "start",
    ]);
    return d;
  }
  assert.equal(r.stderr, "");
  assert.ok(r.stdout.trim().split("\n").every(existsSync));
}
function generate(l = rules, grammar = g, status = 0) {
  const out = fresh(),
    lexer = fresh(),
    file = fresh();
  writeFileSync(lexer, JSON.stringify(l));
  writeFileSync(file, JSON.stringify(grammar));
  const error = run(
    [
      resolve("build/src/cli.js"),
      "generate",
      "--lexer",
      lexer,
      "--grammar",
      file,
      "--out",
      out,
    ],
    status,
  );
  rmSync(lexer);
  rmSync(file);
  if (status) assert.ok(!existsSync(out));
  return { dir: out, error };
}
const standard = generate().dir;
function compile(
  source: string,
  status = 0,
  dir = standard,
  command = "compile",
  out = fresh(),
) {
  const file = fresh();
  writeFileSync(file, source);
  const error = run(
    [join(dir, "analyze.mjs"), command, "--source", file, "--out", out],
    status,
  );
  const files = existsSync(out) ? readdirSync(out).sort() : [];
  return {
    out,
    error,
    files,
    text: (name: string) => read(join(out, name)),
    ast: () => data(join(out, "ast.json")),
    tokens: (): Token[] => data(join(out, "tokens.json")),
  };
}
test("G1 isolated runtime", () => {
  const a = compile(hello, 0, standard, "scan");
  assert.deepEqual(a.files, ["tokens.json"]);
  assert.deepEqual(a.tokens(), tokens);
  const b = compile(hello);
  assert.deepEqual(b.files, [
    "ast.json",
    "ast.svg",
    "cfg.svg",
    "tac.txt",
    "tokens.json",
  ]);
  assert.deepEqual(b.ast(), root);
  assert.equal(b.text("tac.txt"), "decl x\nx = 1\nwrite x\n");
});
test("G2 change read spelling and restore", () => {
  compile("input(x);", 1);
  const { dir } = generate(
    rules.map((r) => (r.kind === "read" ? { ...r, pattern: "input" } : r)),
  );
  assert.equal(compile("input(x);", 0, dir).ast().statements[0].kind, "Read");
  compile("read(x);", 1, dir);
  assert.equal(
    compile("read(x);", 0, generate().dir).ast().statements[0].kind,
    "Read",
  );
});
test("G3 delete and restore production 13", () => {
  const { dir } = generate(rules, {
    ...g,
    productions: g.productions.filter((p) => p.id !== 13),
  });
  assert.equal(compile("int x;", 0, dir).ast().statements[0].value, null);
  assert.deepEqual(compile(hello, 1, dir).error.start, [1, 7]);
  compile(hello, 0, generate().dir);
});
test("G4 invalid regex and symbol", () => {
  assert.match(
    generate([{ kind: "a", pattern: "a*" }], g, 2).error.message,
    /lexer\[0\]/,
  );
  const bad = structuredClone(g);
  bad.productions[12]!.rhs.push("oops");
  assert.match(generate(rules, bad, 2).error.message, /13.*oops/);
});
test("G5 mixed, absent, unsupported tables", () => {
  const { dir } = generate(),
    path = join(dir, "parser.json");
  const original = read(path);
  const broken = data(path);
  delete broken.rows[0].goto.Program;
  writeFileSync(path, JSON.stringify(broken));
  for (const command of ["scan", "compile"]) {
    const result = compile(hello, 2, dir, command);
    assert.deepEqual(result.files, []);
    assert.equal(result.error.stage, "tables");
    assert.equal(result.error.file, path);
    assert.match(result.error.message, /damaged parser/);
  }
  writeFileSync(path, original);
  const scannerPath = join(dir, "scanner.json");
  const scanner = data(scannerPath);
  const saved = read(scannerPath);
  scanner.states[0].edges[0][2] = 0;
  writeFileSync(scannerPath, JSON.stringify(scanner));
  const out = fresh();
  const error = run(
    [join(dir, "analyze.mjs"), "scan", "--source", fresh(), "--out", out],
    2,
  );
  assert.equal(error.file, scannerPath);
  assert.match(error.message, /damaged scanner/);
  assert.ok(!existsSync(out));
  writeFileSync(scannerPath, saved);
  copyFileSync(join(standard, "parser.json"), path);
  assert.deepEqual(compile(hello, 2, dir).files, []);
  rmSync(path);
  assert.deepEqual(compile(hello, 2, dir, "scan").files, []);
  const s = JSON.parse(original);
  s.schemaVersion = 2;
  writeFileSync(path, JSON.stringify(s));
  assert.match(compile(hello, 2, dir).error.message, /schemaVersion/);
});
test("G6 duplicate production", () => {
  const bad = structuredClone(g);
  bad.productions.push({ ...bad.productions[35]!, id: 38 });
  assert.match(generate(rules, bad, 2).error.message, /duplicate/);
});
test("L1 priority and illegal character", () => {
  assert.deepEqual(
    compile("if ifx = == <=", 0, standard, "scan")
      .tokens()
      .map((t) => t.kind),
    ["if", "IDENT", "=", "==", "<=", "EOF"],
  );
  const bad = compile("int x = @;", 1);
  assert.deepEqual(bad.error.start, [1, 9]);
  assert.deepEqual(bad.files, []);
});
test("L2 CRLF and tab", () =>
  assert.deepEqual(compile("int x;\r\n\t@", 1).error.start, [2, 2]));
test("P1 empty lists and statement coverage", () => {
  assert.deepEqual(compile("").ast().statements, []);
  const a = compile(
    "{} int x; x=0; read(x); if(x){} while(x){} write(x);",
  ).ast().statements;
  assert.deepEqual(a[0].statements, []);
  assert.deepEqual(
    a.map((s: { kind: string }) => s.kind),
    ["Block", "VarDecl", "Assign", "Read", "If", "While", "Write"],
  );
});
test("P2 precedence and dangling else", () => {
  const [a, b, c] = compile(
    "write(8-3-2);write(2+3*4);if(1)if(0)write(1);else write(2);",
  ).ast().statements;
  assert.equal(a.value.left.op, "-");
  assert.equal(b.value.right.op, "*");
  assert.equal(c.elseBranch, null);
  assert.equal(c.thenBranch.elseBranch.value.lexeme, "2");
  assert.deepEqual(compile("write(1<2<3);", 1).error.start, [1, 10]);
});
test("P3 EOF diagnostics", () => {
  for (const [src, want] of [
    ["int x", ";"],
    ["{ int x;", "}"],
  ] as const) {
    const a = compile(src, 1);
    assert.deepEqual(a.files, ["tokens.json"]);
    assert.ok(
      a.error.message.includes("EOF") && a.error.message.includes(want),
    );
    assert.deepEqual(a.error.start, [1, src.length + 1]);
    assert.deepEqual(a.tokens().at(-1)?.start, a.error.start);
  }
});
test("I1 sum loop and back edge", () => {
  const a = compile(sum);
  assert.equal(a.text("tac.txt"), read("tests/fixtures/sum.tac"));
  assert.match(a.text("cfg.svg"), /B4(?:-|&#45;)&gt;B1/);
  for (const [input, expected] of [
    [0, 0],
    [2, 0],
    [5, 12],
  ] as const) {
    assert.deepEqual(trace(a.text("tac.txt"), input), [expected]);
  }
});
test("I2 false branch and join", () => {
  const a = compile("if (0) write(1); else write(2);");
  assert.equal(
    a.text("tac.txt"),
    "ifFalse 0 goto L1\nwrite 1\ngoto L2\nL1:\nwrite 2\nL2:\n",
  );
  assert.deepEqual(trace(a.text("tac.txt"), 0), [2]);
  const graph = a.text("cfg.svg").replaceAll("&#45;", "-");
  for (const e of ["B0->B1", "B0->B2", "B1->B3", "B2->B3"])
    assert.ok(graph.includes(e.replace(">", "&gt;")));
});
test("D1 preserve existing outputs", () => {
  const a = compile(hello),
    before = a.files.map(a.text);
  const second = compile(sum, 2, standard, "compile", a.out);
  assert.equal(second.error.file, a.out);
  assert.deepEqual(second.files, a.files);
  assert.deepEqual(a.files.map(a.text), before);
});
test("D2 deterministic JSON, TAC and SVG topology", () => {
  const a = compile(sum),
    b = compile(sum);
  for (const f of a.files) {
    const s = a.text(f);
    assert.equal(s, b.text(f));
    if (f.endsWith("svg")) {
      assert.match(s, /<svg\b/);
      assert.match(s, /<\/svg>/);
      assert.match(s, /class="edge"/);
      assert.match(s, /class="node"/);
      // Compare Graphviz's rendered labels and links without depending on geometry.
      const groups = s.matchAll(
        /<g [^>]*class="(node|edge)"[^>]*>([\s\S]*?)<\/g>/g,
      );
      const records = Array.from(groups, ([, type, body]) => {
        const title = body!.match(/<title>(.*?)<\/title>/)?.[1];
        const labels = Array.from(
          body!.matchAll(/<text [^>]*>(.*?)<\/text>/g),
          (t) => t[1],
        );
        return [type, title, labels.join("|")]
          .join(" ")
          .replaceAll("&#45;", "-")
          .replaceAll("&gt;", ">")
          .replaceAll("&lt;", "<");
      });
      const fixture = f === "cfg.svg" ? "sum.cfg.txt" : "sum.ast.txt";
      assert.deepEqual(
        records.sort(),
        read("tests/fixtures/" + fixture)
          .trim()
          .split("\n")
          .sort(),
      );
    }
  }
});
test("T18 CLI and missing renderer", () => {
  run([join(standard, "analyze.mjs"), "compile"], 2);
  const dir = mkdtempSync(join(tmpdir(), "no-viz-"));
  try {
    cpSync(standard, dir, { recursive: true });
    const a = compile(hello, 3, dir);
    assert.equal(a.error.stage, "render");
    assert.deepEqual(a.files, ["ast.json", "tac.txt", "tokens.json"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Bounded test oracle for the subset of instructions exercised in I1 and I2.
function trace(tac: string, input: number) {
  const lines = tac.trim().split("\n"),
    vars = new Map<string, number>(),
    output: number[] = [];
  const get = (x: string) => vars.get(x) ?? Number(x);
  let pc = 0,
    remaining = 300;
  while (pc < lines.length) {
    assert.ok(
      --remaining > 0 && pc >= 0,
      "invalid jump or non-terminating sample",
    );
    const [op, a, b, c, d] = lines[pc++]!.split(" ") as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (op === "read") vars.set(a, input);
    else if (op === "write") output.push(get(a));
    else if (op === "goto") pc = lines.indexOf(a + ":");
    else if (op === "ifFalse") {
      if (get(a) === 0) pc = lines.indexOf(c + ":");
    } else if (a === "=") {
      assert.ok(!c || ["+", "-", ">"].includes(c));
      vars.set(
        op,
        c === "+"
          ? get(b) + get(d)
          : c === "-"
            ? get(b) - get(d)
            : c === ">"
              ? Number(get(b) > get(d))
              : get(b),
      );
    } else assert.ok(op === "decl" || op.endsWith(":"));
  }
  return output;
}

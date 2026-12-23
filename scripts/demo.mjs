// Offline rehearsal after npm run build. Keep each run for inspection.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const path = (name) => resolve(root, name);
mkdirSync(path("out"), { recursive: true });
const dir = mkdtempSync(path("out/show-"));
const file = (name) => join(dir, name);
const read = (name) => readFileSync(file(name), "utf8");
const json = (name) => JSON.parse(read(name));

function run(args, expected = 0) {
  console.log("$ node", ...args);
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, result.stderr);
  if (expected) {
    const diagnostic = JSON.parse(result.stderr);
    console.log(diagnostic);
    assert.equal(diagnostic.stage, "parse");
    assert.deepEqual(diagnostic.start, [1, 6]);
    return diagnostic;
  }
  process.stdout.write(result.stdout);
}
function generate(lexer, name) {
  run([
    "build/src/cli.js",
    "generate",
    "--lexer",
    lexer,
    "--grammar",
    "rules/grammar.json",
    "--out",
    file(name),
  ]);
}
function compile(version, source, out, status = 0) {
  const error = run(
    [
      file(version + "/analyze.mjs"),
      "compile",
      "--source",
      source,
      "--out",
      file(out),
    ],
    status,
  );
  assert.deepEqual(
    readdirSync(file(out)).sort(),
    status
      ? ["tokens.json"]
      : ["ast.json", "ast.svg", "cfg.svg", "tac.txt", "tokens.json"],
  );
  return error;
}

generate("rules/lexer.json", "base");
const conflicts = json("base/conflicts.json");
assert.equal(conflicts.length, 1);
assert.equal(conflicts[0].lookahead, "else");
assert.equal(conflicts[0].chosen.kind, "shift");
console.log(JSON.stringify(conflicts, null, 2));
compile("base", "web/shared/samples/sum.mc", "sum");
assert.equal(
  read("sum/tac.txt"),
  readFileSync(path("tests/fixtures/sum.tac"), "utf8"),
);
console.log(read("sum/tac.txt"));

writeFileSync(file("input.mc"), "input(x);");
assert.match(
  compile("base", file("input.mc"), "before", 1).message,
  /unexpected \(/,
);
const rules = JSON.parse(readFileSync(path("rules/lexer.json"), "utf8"));
rules.find((r) => r.kind === "read").pattern = "input";
writeFileSync(file("lexer.json"), JSON.stringify(rules, null, 2));
generate(file("lexer.json"), "changed");
compile("changed", file("input.mc"), "after");
const [statement] = json("after/ast.json").statements;
assert.equal(statement.kind, "Read");
assert.equal(statement.name, "x");
console.log(statement);
writeFileSync(file("bad.mc"), "int x");
assert.match(compile("base", file("bad.mc"), "error", 1).message, /EOF.*;/);
console.log("演示验证通过，结果保存在", dir);

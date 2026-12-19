import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { buildScanner } from "./lexer/build.js";
import { buildParser } from "./parser/build.js";
import { options, empty, fail, json, save } from "./shared/io.js";
import { fingerprint, validateTables, type Manifest } from "./shared/tables.js";

const runtime = [
  "runtime",
  "shared/io",
  "shared/tables",
  "shared/types",
  "ast/actions",
  "ast/dot",
  "ir/code",
  "lexer/scan",
  "parser/parse",
];
let stage = "args",
  file = "",
  tmp = "";
try {
  const { opts } = options(["lexer", "grammar", "out"], ["generate"]);
  const out = resolve(opts.out!);
  empty((file = out));
  const header = { schemaVersion: 1, generationId: randomUUID() } as const;
  stage = "lexer";
  const scanner = buildScanner(json((file = opts.lexer!)), header);
  const terminals = scanner.states.flatMap((s) =>
    s.accept && !s.accept.skip ? [s.accept.kind] : [],
  );
  stage = "grammar";
  const { table, conflicts } = buildParser(
    json((file = opts.grammar!)),
    terminals,
    header,
  );
  validateTables(scanner, table);
  stage = "publish";
  file = out;
  mkdirSync(dirname(out), { recursive: true });
  tmp = mkdtempSync(out + ".tmp-");
  const manifest: Manifest = {
    generationId: header.generationId,
    scanner: fingerprint(scanner),
    parser: fingerprint(table),
  };
  const files = {
    "scanner.json": scanner,
    "parser.json": table,
    "conflicts.json": conflicts,
    "analyze.mjs":
      "import {run} from './runtime/runtime.js'\nawait run(import.meta.dirname, " +
      JSON.stringify(manifest) +
      ")\n",
  };
  for (const [name, data] of Object.entries(files)) save(join(tmp, name), data);
  for (const name of runtime) {
    const dest = join(tmp, "runtime", name + ".js");
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(import.meta.dirname, name + ".js"), dest);
  }
  save(join(tmp, "runtime", "package.json"), { type: "module" });
  empty(out);
  renameSync(tmp, out);
  tmp = "";
  console.log(
    [...Object.keys(files), "runtime"].map((n) => join(out, n)).join("\n"),
  );
} catch (e) {
  fail(stage, file, e);
} finally {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}

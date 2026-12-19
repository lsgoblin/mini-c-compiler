import { join } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { empty, options, fail, json, save } from "./shared/io.js";
import { checkTable, validateTables, type Manifest } from "./shared/tables.js";
import { scan } from "./lexer/scan.js";
import { parse } from "./parser/parse.js";
import { reduce } from "./ast/actions.js";
import { astDot, cfgDot, renderSvg } from "./ast/dot.js";
import { lower, buildCFG, formatTac } from "./ir/code.js";

export async function run(dir: string, manifest: Manifest, render = renderSvg) {
  let stage = "args",
    file = "";
  try {
    const { command, opts } = options(["source", "out"], ["scan", "compile"]);
    const out = opts.out!;
    empty((file = out));
    stage = "tables";
    const scannerData = json((file = join(dir, "scanner.json")));
    checkTable(scannerData, manifest, "scanner");
    const parserData = json((file = join(dir, "parser.json")));
    checkTable(parserData, manifest, "parser");
    const { scanner, parser } = validateTables(scannerData, parserData);
    stage = "source";
    const source = readFileSync((file = opts.source!), "utf8");
    stage = "scan";
    const tokens = scan(scanner, source);
    stage = "output";
    mkdirSync((file = out), { recursive: true });
    const paths: string[] = [];
    function write(name: string, data: unknown) {
      save((file = join(out, name)), data);
      paths.push(file);
    }
    write("tokens.json", tokens);
    if (command === "compile") {
      stage = "parse";
      file = opts.source!;
      const root = parse(parser, tokens, reduce),
        code = lower(root);
      stage = "output";
      write("ast.json", root);
      write("tac.txt", formatTac(code));
      stage = "render";
      file = join(out, "ast.svg");
      write("ast.svg", await render(astDot(root)));
      file = join(out, "cfg.svg");
      write("cfg.svg", await render(cfgDot(buildCFG(code))));
    }
    console.log(paths.join("\n"));
  } catch (e) {
    fail(stage, file, e);
  }
}
